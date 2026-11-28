use argon2::{Algorithm, Argon2, Params, Version};

use chacha20poly1305::{
    XChaCha20Poly1305, XNonce,
    aead::{Aead, KeyInit, Payload},
};

use hkdf::Hkdf;
use sha2::Sha256;

use zeroize::{Zeroize, ZeroizeOnDrop, Zeroizing};

use serde::{Deserialize, Serialize};

use base64::{Engine as _, engine::general_purpose::URL_SAFE_NO_PAD};

use crate::address;
use crate::keys::{WalletKeys, secure_random};

/* KRYNT SECURE VAULT R02 */

const MAGIC: &[u8; 8] = b"KRYNT002";

const MEMORY: u32 = 65_536;
const ITERATIONS: u32 = 3;
const PARALLELISM: u32 = 4;

const SALT_SIZE: usize = 16;
const NONCE_SIZE: usize = 24;

const HEADER_SIZE: usize = 8 + SALT_SIZE + NONCE_SIZE;

const MAX_PAYLOAD: usize = 16_384;

const DOMAIN: &[u8] = b"KRYNT/R02/VAULT/TON-MAINNET/V5R1";

type VaultResult<T> = Result<T, &'static str>;

/* Private recovery record */

#[derive(Serialize, Deserialize, Zeroize, ZeroizeOnDrop)]
#[serde(deny_unknown_fields)]
pub(crate) struct RecoveryRecord {
    pub network: i32,

    pub contract: String,

    pub wallet_id: i32,

    pub address: String,

    pub mnemonic: String,
}

/* Argon2id + HKDF */

fn derive_key(password: &str, salt: &[u8]) -> VaultResult<Zeroizing<[u8; 32]>> {
    if password.chars().count() < 16 || password.len() > 1024 {
        return Err("Invalid password length");
    }

    if salt.len() != SALT_SIZE {
        return Err("Invalid salt");
    }

    let params = Params::new(MEMORY, ITERATIONS, PARALLELISM, Some(32))
        .map_err(|_| "Invalid KDF parameters")?;

    let argon = Argon2::new(Algorithm::Argon2id, Version::V0x13, params);

    let mut master = Zeroizing::new([0u8; 32]);

    argon
        .hash_password_into(password.as_bytes(), salt, &mut master[..])
        .map_err(|_| "Argon2id failed")?;

    let hkdf = Hkdf::<Sha256>::new(Some(salt), &master[..]);

    let mut key = Zeroizing::new([0u8; 32]);

    hkdf.expand(DOMAIN, &mut key[..])
        .map_err(|_| "HKDF failed")?;

    Ok(key)
}

/* Verify wallet ownership and identity */

fn verify_record(record: &RecoveryRecord) -> VaultResult<WalletKeys> {
    if record.network != address::NETWORK_ID
        || record.contract != "v5r1"
        || !address::valid_wallet_id(record.wallet_id)
        || record.mnemonic.split_whitespace().count() != 24
    {
        return Err("Invalid wallet parameters");
    }

    let keys = WalletKeys::restore(&record.mnemonic)?;

    let restored = address::derive_address(&keys.public_key(), record.wallet_id)?;

    if restored != record.address {
        return Err("Recovery address mismatch");
    }

    Ok(keys)
}

/* Encrypt recovery file */

pub(crate) fn seal(record: &RecoveryRecord, password: &str) -> VaultResult<String> {
    verify_record(record)?;

    let salt = secure_random::<SALT_SIZE>()?;
    let nonce = secure_random::<NONCE_SIZE>()?;

    let key = derive_key(password, &salt[..])?;

    let cipher =
        XChaCha20Poly1305::new_from_slice(&key[..]).map_err(|_| "Cipher initialization failed")?;

    let plaintext = Zeroizing::new(serde_json::to_vec(record).map_err(|_| "Serialization failed")?);

    if plaintext.len() > MAX_PAYLOAD {
        return Err("Recovery payload too large");
    }

    let mut container = Vec::new();

    container.extend_from_slice(MAGIC);
    container.extend_from_slice(&salt[..]);
    container.extend_from_slice(&nonce[..]);

    let ciphertext = cipher
        .encrypt(
            XNonce::from_slice(&nonce[..]),
            Payload {
                msg: &plaintext[..],
                aad: &container,
            },
        )
        .map_err(|_| "Encryption failed")?;

    container.extend_from_slice(&ciphertext);

    let encoded = URL_SAFE_NO_PAD.encode(container);

    /* Verify actual encrypted output */

    let (restored, _) = open(&encoded, password)?;

    if restored.address != record.address
        || restored.wallet_id != record.wallet_id
        || restored.mnemonic != record.mnemonic
    {
        return Err("Recovery verification failed");
    }

    Ok(encoded)
}

/* Authenticate and decrypt */

pub(crate) fn open(contents: &str, password: &str) -> VaultResult<(RecoveryRecord, WalletKeys)> {
    let contents = contents.trim();

    if contents.len() > 24_000 {
        return Err("Recovery file too large");
    }

    let container = URL_SAFE_NO_PAD
        .decode(contents)
        .map_err(|_| "Invalid recovery encoding")?;

    if URL_SAFE_NO_PAD.encode(&container) != contents {
        return Err("Noncanonical encoding");
    }

    if container.len() < HEADER_SIZE + 16 || container.len() > HEADER_SIZE + MAX_PAYLOAD + 16 {
        return Err("Invalid recovery file");
    }

    if &container[..8] != MAGIC {
        return Err("Unsupported vault version");
    }

    let salt = &container[8..24];

    let nonce = &container[24..48];

    let key = derive_key(password, salt)?;

    let cipher =
        XChaCha20Poly1305::new_from_slice(&key[..]).map_err(|_| "Invalid encryption key")?;

    let plaintext = Zeroizing::new(
        cipher
            .decrypt(
                XNonce::from_slice(nonce),
                Payload {
                    msg: &container[HEADER_SIZE..],
                    aad: &container[..HEADER_SIZE],
                },
            )
            .map_err(|_| "Wrong password or damaged file")?,
    );

    let record: RecoveryRecord =
        serde_json::from_slice(&plaintext[..]).map_err(|_| "Invalid recovery record")?;

    let keys = verify_record(&record)?;

    Ok((record, keys))
}

/* Recovery tests */

#[cfg(test)]
mod tests {

    use super::*;

    const PHRASE: &str = "open you repeat drift approve view between cover myth feed rice cloud library index chase crime minute roast vault error kid abandon velvet vacuum";

    const PASSWORD: &str = "KRYNT-TEST-PASSWORD-ONLY";

    #[test]
    fn encrypted_custom_wallet_recovery() {
        let keys = WalletKeys::restore(PHRASE).unwrap();

        let id = address::custom_wallet_id(666).unwrap();

        let expected = address::derive_address(&keys.public_key(), id).unwrap();

        let record = RecoveryRecord {
            network: -239,

            contract: "v5r1".into(),

            wallet_id: id,

            address: expected.clone(),

            mnemonic: PHRASE.into(),
        };

        let encrypted = seal(&record, PASSWORD).unwrap();

        assert!(!encrypted.contains(PHRASE));

        let (restored, restored_keys) = open(&encrypted, PASSWORD).unwrap();

        assert_eq!(restored.address, expected);

        assert_eq!(restored.wallet_id, id);

        assert_eq!(restored_keys.public_key(), keys.public_key());

        assert!(open(&encrypted, "WRONG-TEST-PASSWORD").is_err());

        let mut damaged = URL_SAFE_NO_PAD.decode(&encrypted).unwrap();

        let last = damaged.len() - 1;

        damaged[last] ^= 1;

        let tampered = URL_SAFE_NO_PAD.encode(damaged);

        assert!(open(&tampered, PASSWORD).is_err());
    }
}
