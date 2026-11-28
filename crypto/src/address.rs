use rston::cell::{CellBuilder, HashBytes};

use rston::models::{StateInit, StdAddr};

use rston::wallet::{WALLET_V5R1_ID_DEFAULT, WalletV5Data, WalletVersion, get_code};

/* KRYNT / ADDRESS ENGINE R01 */

pub(crate) const NETWORK_ID: i32 = -239;

pub(crate) const WORKCHAIN: i8 = 0;

pub(crate) const STANDARD_ID: i32 = WALLET_V5R1_ID_DEFAULT;

pub(crate) const MAX_CONTEXT: u32 = 0x7fff_ffff;

type AddressResult<T> = Result<T, &'static str>;

/* Wallet V5R1 custom context */

pub(crate) fn custom_wallet_id(context: u32) -> AddressResult<i32> {
    if context > MAX_CONTEXT {
        return Err("Invalid wallet context");
    }

    Ok(NETWORK_ID ^ context as i32)
}

/* Supported wallet identifiers */

pub(crate) fn valid_wallet_id(wallet_id: i32) -> bool {
    wallet_id == STANDARD_ID || wallet_id < 0
}

/* Standard Mainnet address */

pub(crate) fn standard_address(public_key: &[u8; 32]) -> AddressResult<String> {
    derive_address(public_key, STANDARD_ID)
}

/* Custom Mainnet address */

pub(crate) fn custom_address(public_key: &[u8; 32], context: u32) -> AddressResult<String> {
    let wallet_id = custom_wallet_id(context)?;

    derive_address(public_key, wallet_id)
}

/* Public-key-only address derivation */

pub(crate) fn derive_address(public_key: &[u8; 32], wallet_id: i32) -> AddressResult<String> {
    if !valid_wallet_id(wallet_id) {
        return Err("Unsupported wallet ID");
    }

    let code = get_code(WalletVersion::V5R1)
        .map_err(|_| "Contract code unavailable")?
        .clone();

    let data = WalletV5Data::new(wallet_id, HashBytes(*public_key))
        .to_cell()
        .map_err(|_| "Wallet data serialization failed")?;

    let state = StateInit {
        code: Some(code),

        data: Some(data),

        ..Default::default()
    };

    let cell = CellBuilder::build_from(state).map_err(|_| "StateInit construction failed")?;

    let address = StdAddr::new(WORKCHAIN, *cell.repr_hash());

    let friendly = address.display_base64_url(false).to_string();

    if friendly.len() != 48 || !friendly.starts_with("UQ") {
        return Err("Invalid address format");
    }

    Ok(friendly)
}

/* Address engine tests */

#[cfg(test)]
mod tests {

    use super::*;

    use crate::keys::WalletKeys;

    use rston::Wallet;

    // PUBLIC TEST MNEMONIC.
    // NEVER FUND THIS WALLET.

    const TEST_PHRASE: &str = "open you repeat drift approve view between cover myth feed rice cloud library index chase crime minute roast vault error kid abandon velvet vacuum";

    #[test]
    fn standard_known_vector() {
        let keys = WalletKeys::restore(TEST_PHRASE).unwrap();

        let address = standard_address(&keys.public_key()).unwrap();

        assert_eq!(address, "UQAa7ATvJFkxQN73j8_PiZeEb5-yFPvs7JDHzQfsHGAhO3kg");
    }

    #[test]
    fn custom_context_matches_sdk() {
        let keys = WalletKeys::restore(TEST_PHRASE).unwrap();

        for context in [0, 1, 666, 123456, MAX_CONTEXT] {
            let id = custom_wallet_id(context).unwrap();

            let calculated = custom_address(&keys.public_key(), context).unwrap();

            let reference =
                Wallet::new_with_params(WalletVersion::V5R1, keys.keypair().clone(), WORKCHAIN, id)
                    .unwrap();

            assert_eq!(
                calculated,
                reference.address.display_base64_url(false).to_string()
            );
        }
    }

    #[test]
    fn different_contexts_different_addresses() {
        let keys = WalletKeys::restore(TEST_PHRASE).unwrap();

        let public_key = keys.public_key();

        let first = custom_address(&public_key, 1).unwrap();

        let second = custom_address(&public_key, 2).unwrap();

        assert_ne!(first, second);
    }

    #[test]
    fn context_boundaries() {
        assert_eq!(STANDARD_ID, 2_147_483_409);

        assert_eq!(custom_wallet_id(0).unwrap(), -239);

        assert!(custom_wallet_id(MAX_CONTEXT).is_ok());

        assert!(custom_wallet_id(MAX_CONTEXT + 1).is_err());

        assert!(!valid_wallet_id(0));

        assert!(!valid_wallet_id(2_147_483_645));
    }
}
