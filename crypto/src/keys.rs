use bip39::Language;

use rston::mnemonic::{KeyPair, Mnemonic};

use ed25519_dalek::{Signer, SigningKey};

use zeroize::Zeroizing;

/* KRYNT / KEY ENGINE R01 */

const MNEMONIC_WORDS: usize = 24;
const ENTROPY_BYTES: usize = 48;
const MAX_ATTEMPTS: usize = 16_384;

type KeyResult<T> = Result<T, &'static str>;

/* Secret key container */

pub(crate) struct WalletKeys {
    phrase: Zeroizing<String>,
    pair: KeyPair,
}

impl WalletKeys {
    /* Generate new TON wallet keys */

    pub(crate) fn generate() -> KeyResult<Self> {
        let dictionary = Language::English.word_list();

        for _ in 0..MAX_ATTEMPTS {
            let entropy = secure_random::<ENTROPY_BYTES>()?;

            let mut phrase = Zeroizing::new(String::with_capacity(256));

            for i in 0..MNEMONIC_WORDS {
                let index = u16::from_le_bytes([entropy[i * 2], entropy[i * 2 + 1]]) & 2047;

                if i != 0 {
                    phrase.push(' ');
                }

                phrase.push_str(dictionary[index as usize]);
            }

            // Validate using TON mnemonic rules.
            // This is not BIP39 key derivation.

            let mnemonic = match Mnemonic::from_str(phrase.as_str(), None) {
                Ok(value) => value,
                Err(_) => continue,
            };

            let pair = mnemonic
                .to_key_pair()
                .map_err(|_| "Key derivation failed")?;

            verify_keypair(&pair)?;

            return Ok(Self { phrase, pair });
        }

        Err("Mnemonic generation failed")
    }

    /* Restore existing TON mnemonic */

    pub(crate) fn restore(phrase: &str) -> KeyResult<Self> {
        let mnemonic = Mnemonic::from_str(phrase, None).map_err(|_| "Invalid TON mnemonic")?;

        let pair = mnemonic
            .to_key_pair()
            .map_err(|_| "Key derivation failed")?;

        verify_keypair(&pair)?;

        Ok(Self {
            phrase: Zeroizing::new(phrase.to_owned()),
            pair,
        })
    }

    /* Public key */

    pub(crate) fn public_key(&self) -> [u8; 32] {
        self.pair.public_key
    }

    /* Internal access only */

    pub(crate) fn keypair(&self) -> &KeyPair {
        &self.pair
    }

    pub(crate) fn mnemonic(&self) -> &str {
        self.phrase.as_str()
    }
}

/* Cryptographically secure randomness */

pub(crate) fn secure_random<const N: usize>() -> KeyResult<Zeroizing<[u8; N]>> {
    let mut bytes = Zeroizing::new([0u8; N]);

    getrandom::fill(&mut bytes[..]).map_err(|_| "Secure randomness unavailable")?;

    Ok(bytes)
}

/* Ed25519 signature self-test */

fn verify_keypair(pair: &KeyPair) -> KeyResult<()> {
    let signing_key =
        SigningKey::from_keypair_bytes(&pair.secret_key).map_err(|_| "Invalid Ed25519 keypair")?;

    let verifying_key = signing_key.verifying_key();

    if verifying_key.to_bytes() != pair.public_key {
        return Err("Public key mismatch");
    }

    let challenge = secure_random::<32>()?;

    let signature = signing_key.sign(&challenge[..]);

    verifying_key
        .verify_strict(&challenge[..], &signature)
        .map_err(|_| "Signature verification failed")?;

    Ok(())
}

/* Cryptographic tests */

#[cfg(test)]
mod tests {

    use super::*;

    #[test]
    fn random_source_works() {
        let a = secure_random::<32>().unwrap();
        let b = secure_random::<32>().unwrap();

        assert!(a.iter().any(|&x| x != 0));
        assert!(b.iter().any(|&x| x != 0));
        assert!(a[..] != b[..]);
    }

    #[test]
    fn generate_and_restore() {
        let wallet = WalletKeys::generate().unwrap();

        assert_eq!(wallet.mnemonic().split_whitespace().count(), 24);

        let restored = WalletKeys::restore(wallet.mnemonic()).unwrap();

        assert_eq!(wallet.public_key(), restored.public_key());
    }

    #[test]
    fn invalid_mnemonic_rejected() {
        assert!(WalletKeys::restore("invalid mnemonic").is_err());
    }

    #[test]
    fn independent_wallets() {
        let first = WalletKeys::generate().unwrap();

        let second = WalletKeys::generate().unwrap();

        assert_ne!(first.public_key(), second.public_key());
    }
}
