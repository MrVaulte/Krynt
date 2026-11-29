#![forbid(unsafe_code)]

mod address;
mod keys;
mod transaction;
mod vanity;
mod vault;

use wasm_bindgen::prelude::*;
use zeroize::Zeroizing;

use keys::WalletKeys;
use vanity::{SearchState, VanityEngine};
use vault::RecoveryRecord;

#[wasm_bindgen]
pub fn core_version() -> String {
    "KRYNT-R02.1".into()
}

#[wasm_bindgen]
pub fn network_id() -> i32 {
    address::NETWORK_ID
}

#[wasm_bindgen]
pub fn wallet_id() -> i32 {
    address::STANDARD_ID
}

#[wasm_bindgen]
pub fn search_complexity(suffix: &str) -> Result<u32, JsValue> {
    vanity::expected_attempts(suffix).map_err(JsValue::from_str)
}

#[wasm_bindgen]
pub struct Engine {
    keys: WalletKeys,
    search: Option<VanityEngine>,
    completed: Option<(String, i32)>,
}

impl Engine {
    fn from_keys(keys: WalletKeys, suffix: String) -> Result<Self, &'static str> {
        let search = VanityEngine::new(keys.public_key(), suffix)?;

        Ok(Self {
            keys,
            search: Some(search),
            completed: None,
        })
    }

    fn from_words(phrase: &str, id: i32) -> Result<Self, &'static str> {
        if !address::valid_wallet_id(id) {
            return Err("Invalid wallet ID");
        }

        if phrase.split_whitespace().count() != 24 {
            return Err("Expected 24 words");
        }

        let normalized = Zeroizing::new(phrase.split_whitespace().collect::<Vec<_>>().join(" "));

        let keys = WalletKeys::restore(normalized.as_str())?;

        let addr = address::derive_address(&keys.public_key(), id)?;

        Ok(Self {
            keys,
            search: None,
            completed: Some((addr, id)),
        })
    }

    fn next_state(&mut self, batch: u32) -> Result<SearchState, &'static str> {
        let search = self.search.as_mut().ok_or("Search unavailable")?;

        let state = search.step(batch)?;

        if state.found {
            let id = state.wallet_id.ok_or("Missing wallet ID")?;

            let verified = address::derive_address(&self.keys.public_key(), id)?;

            if verified != state.candidate {
                return Err("Address mismatch");
            }

            self.completed = Some((verified, id));
        }

        Ok(state)
    }

    fn recovery_record(&self) -> Result<RecoveryRecord, &'static str> {
        let (addr, id) = self.completed.as_ref().ok_or("Wallet not ready")?;

        Ok(RecoveryRecord {
            network: address::NETWORK_ID,
            contract: "v5r1".into(),
            wallet_id: *id,
            address: addr.clone(),
            mnemonic: self.keys.mnemonic().to_owned(),
        })
    }
}

#[wasm_bindgen]
impl Engine {
    #[wasm_bindgen(constructor)]
    pub fn new(suffix: String) -> Result<Engine, JsValue> {
        if !vanity::valid_suffix(&suffix) {
            return Err(JsValue::from_str("Invalid suffix"));
        }

        let keys = WalletKeys::generate().map_err(JsValue::from_str)?;

        Self::from_keys(keys, suffix).map_err(JsValue::from_str)
    }

    pub fn step(&mut self, batch: u32) -> Result<String, JsValue> {
        let state = self.next_state(batch).map_err(JsValue::from_str)?;

        serde_json::to_string(&state).map_err(|_| JsValue::from_str("Serialization failed"))
    }

    pub fn state(&self) -> Result<String, JsValue> {
        let state = match &self.search {
            Some(search) => search.state(),

            None => {
                let (addr, id) = self
                    .completed
                    .as_ref()
                    .ok_or_else(|| JsValue::from_str("Wallet unavailable"))?;

                SearchState {
                    attempts: 1,
                    expected_attempts: 1,
                    budget: 1,
                    candidate: addr.clone(),
                    found: true,
                    exhausted: false,
                    wallet_id: Some(*id),
                }
            }
        };

        serde_json::to_string(&state).map_err(|_| JsValue::from_str("Serialization failed"))
    }

    pub fn is_complete(&self) -> bool {
        self.completed.is_some()
    }

    pub fn result_address(&self) -> Result<String, JsValue> {
        self.completed
            .as_ref()
            .map(|v| v.0.clone())
            .ok_or_else(|| JsValue::from_str("Wallet unavailable"))
    }

    pub fn result_wallet_id(&self) -> Result<i32, JsValue> {
        self.completed
            .as_ref()
            .map(|v| v.1)
            .ok_or_else(|| JsValue::from_str("Wallet unavailable"))
    }

    pub fn preview_gram(
        &self,
        recipient: &str,
        amount: &str,
        seqno: u32,
        valid_until: u32,
        deploy: bool,
    ) -> Result<String, JsValue> {
        let (sender, id) = self
            .completed
            .as_ref()
            .ok_or_else(|| JsValue::from_str("Wallet unavailable"))?;

        transaction::preview_gram(
            &self.keys,
            *id,
            sender,
            recipient,
            amount,
            seqno,
            valid_until,
            deploy,
        )
        .map_err(JsValue::from_str)
    }

    /* Explicit mnemonic display */

    pub fn recovery_words(&self) -> Result<String, JsValue> {
        if !self.is_complete() {
            return Err(JsValue::from_str("Wallet not ready"));
        }

        Ok(self.keys.mnemonic().to_owned())
    }

    /* Encrypted backup */

    pub fn backup(&self, password: String) -> Result<String, JsValue> {
        let password = Zeroizing::new(password);

        let record = self.recovery_record().map_err(JsValue::from_str)?;

        vault::seal(&record, password.as_str()).map_err(JsValue::from_str)
    }

    /* Import mnemonic and wallet ID */

    pub fn restore_words(phrase: String, id: i32) -> Result<Engine, JsValue> {
        let phrase = Zeroizing::new(phrase);

        Self::from_words(phrase.as_str(), id).map_err(JsValue::from_str)
    }

    /* Import encrypted recovery file */

    pub fn restore(contents: String, password: String) -> Result<Engine, JsValue> {
        let password = Zeroizing::new(password);

        let (record, keys) =
            vault::open(&contents, password.as_str()).map_err(JsValue::from_str)?;

        Ok(Self {
            keys,
            search: None,
            completed: Some((record.address.clone(), record.wallet_id)),
        })
    }
}

#[cfg(test)]
mod tests {

    use super::*;

    // PUBLIC TEST VECTOR. NEVER FUND.
    const PHRASE: &str = "open you repeat drift approve view between cover myth feed rice cloud library index chase crime minute roast vault error kid abandon velvet vacuum";

    const EXPECTED: &str = "UQAa7ATvJFkxQN73j8_PiZeEb5-yFPvs7JDHzQfsHGAhO3kg";

    #[test]
    fn mainnet_parameters() {
        assert_eq!(network_id(), -239);
        assert_eq!(wallet_id(), 2_147_483_409);
    }

    #[test]
    fn ton_v5r1_known_vector() {
        let engine = Engine::from_words(PHRASE, address::STANDARD_ID).unwrap();

        assert_eq!(engine.result_address().unwrap(), EXPECTED);
    }

    #[test]
    fn invalid_mnemonic_rejected() {
        assert!(Engine::from_words("invalid mnemonic", address::STANDARD_ID,).is_err());
    }

    #[test]
    fn secure_randomness() {
        let a = keys::secure_random::<32>().unwrap();
        let b = keys::secure_random::<32>().unwrap();

        assert_ne!(a[..], b[..]);
        assert!(a.iter().any(|&v| v != 0));
        assert!(b.iter().any(|&v| v != 0));
    }

    #[test]
    fn engine_standard_integration() {
        let keys = WalletKeys::restore(PHRASE).unwrap();

        let mut engine = Engine::from_keys(keys, String::new()).unwrap();

        let state = engine.next_state(128).unwrap();

        assert!(state.found);
        assert_eq!(state.candidate, EXPECTED);
        assert_eq!(state.attempts, 1);
    }

    #[test]
    fn public_state_contains_no_secrets() {
        let engine = Engine::from_words(PHRASE, address::STANDARD_ID).unwrap();

        let json = engine.state().unwrap();

        assert!(!json.contains(PHRASE));

        let value: serde_json::Value = serde_json::from_str(&json).unwrap();

        assert!(value.get("mnemonic").is_none());
        assert!(value.get("private_key").is_none());
        assert!(value.get("secret_key").is_none());
    }

    #[test]
    fn custom_words_restore_exact_address() {
        let id = address::custom_wallet_id(666).unwrap();

        let engine = Engine::from_words(PHRASE, id).unwrap();

        let phrase = Zeroizing::new(engine.recovery_words().unwrap());

        let restored = Engine::from_words(phrase.as_str(), id).unwrap();

        assert_eq!(
            engine.result_address().unwrap(),
            restored.result_address().unwrap()
        );

        assert_eq!(restored.result_wallet_id().unwrap(), id);
    }

    #[test]
    fn different_id_changes_address() {
        let a = Engine::from_words(PHRASE, address::STANDARD_ID).unwrap();

        let id = address::custom_wallet_id(666).unwrap();

        let b = Engine::from_words(PHRASE, id).unwrap();

        assert_ne!(a.result_address().unwrap(), b.result_address().unwrap());
    }
}
