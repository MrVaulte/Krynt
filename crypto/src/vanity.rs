use crate::address::{
    MAX_CONTEXT, STANDARD_ID, custom_wallet_id, derive_address, standard_address,
};

use crate::keys::secure_random;

use serde::Serialize;

/* KRYNT / VANITY ENGINE R01 */

const MAX_SUFFIX: usize = 4;
const ALPHABET_SIZE: u32 = 64;
const BUDGET_MULTIPLIER: u32 = 4;
const MAX_BATCH: u32 = 8192;

type SearchResult<T> = Result<T, &'static str>;

/* Public search statistics */

#[derive(Serialize)]
pub(crate) struct SearchState {
    pub attempts: u32,

    pub expected_attempts: u32,

    pub budget: u32,

    pub candidate: String,

    pub found: bool,

    pub exhausted: bool,

    pub wallet_id: Option<i32>,
}

/* Search engine */

pub(crate) struct VanityEngine {
    public_key: [u8; 32],

    suffix: String,

    offset: u32,

    attempts: u32,

    expected_attempts: u32,

    budget: u32,

    candidate: String,

    found_wallet_id: Option<i32>,
}

/* Input validation */

pub(crate) fn valid_suffix(suffix: &str) -> bool {
    suffix.len() <= MAX_SUFFIX
        && suffix
            .bytes()
            .all(|byte| byte.is_ascii_alphanumeric() || byte == b'_' || byte == b'-')
}

/* Expected search complexity */

pub(crate) fn expected_attempts(suffix: &str) -> SearchResult<u32> {
    if !valid_suffix(suffix) {
        return Err("Invalid address suffix");
    }

    Ok(ALPHABET_SIZE.pow(suffix.len() as u32))
}

/* Wrap context without overflow */

fn context_at(offset: u32, attempts: u32) -> u32 {
    offset.wrapping_add(attempts) & MAX_CONTEXT
}

impl VanityEngine {
    /* Initialize search */

    pub(crate) fn new(public_key: [u8; 32], suffix: String) -> SearchResult<Self> {
        let expected = expected_attempts(&suffix)?;

        let entropy = secure_random::<4>()?;

        let offset = u32::from_le_bytes(*entropy) & MAX_CONTEXT;

        let budget = if suffix.is_empty() {
            1
        } else {
            expected * BUDGET_MULTIPLIER
        };

        Ok(Self {
            public_key,

            suffix,

            offset,

            attempts: 0,

            expected_attempts: expected,

            budget,

            candidate: String::new(),

            found_wallet_id: None,
        })
    }

    /* Compute real address candidates */

    pub(crate) fn step(&mut self, batch: u32) -> SearchResult<SearchState> {
        let batch = batch.clamp(1, MAX_BATCH);

        for _ in 0..batch {
            if self.found_wallet_id.is_some() || self.attempts >= self.budget {
                break;
            }

            let wallet_id;
            let address;

            if self.suffix.is_empty() {
                wallet_id = STANDARD_ID;

                address = standard_address(&self.public_key)?;
            } else {
                let context = context_at(self.offset, self.attempts);

                wallet_id = custom_wallet_id(context)?;

                address = derive_address(&self.public_key, wallet_id)?;
            }

            self.attempts += 1;

            let matched = address.ends_with(&self.suffix);

            self.candidate = address;

            if matched {
                self.found_wallet_id = Some(wallet_id);

                break;
            }
        }

        Ok(self.state())
    }

    /* Return public search state */

    pub(crate) fn state(&self) -> SearchState {
        SearchState {
            attempts: self.attempts,

            expected_attempts: self.expected_attempts,

            budget: self.budget,

            candidate: self.candidate.clone(),

            found: self.found_wallet_id.is_some(),

            exhausted: self.found_wallet_id.is_none() && self.attempts >= self.budget,

            wallet_id: self.found_wallet_id,
        }
    }
}

/* KRYNT / VANITY TESTS */

#[cfg(test)]
mod tests {

    use super::*;

    use crate::keys::WalletKeys;

    const TEST_PHRASE: &str = "open you repeat drift approve view between cover myth feed rice cloud library index chase crime minute roast vault error kid abandon velvet vacuum";

    #[test]
    fn suffix_validation() {
        assert!(valid_suffix(""));
        assert!(valid_suffix("6"));
        assert!(valid_suffix("66"));
        assert!(valid_suffix("666"));
        assert!(valid_suffix("0666"));
        assert!(valid_suffix("HELL"));
        assert!(valid_suffix("_-"));

        assert!(!valid_suffix("HELLO"));
        assert!(!valid_suffix("****"));
        assert!(!valid_suffix("A B"));
        assert!(!valid_suffix("!"));
    }

    #[test]
    fn expected_complexity() {
        assert_eq!(expected_attempts("6").unwrap(), 64);

        assert_eq!(expected_attempts("66").unwrap(), 4096);

        assert_eq!(expected_attempts("666").unwrap(), 262144);

        assert_eq!(expected_attempts("0666").unwrap(), 16777216);
    }

    #[test]
    fn context_wraparound() {
        assert_eq!(context_at(MAX_CONTEXT, 1), 0);

        assert_eq!(context_at(MAX_CONTEXT, 2), 1);
    }

    #[test]
    fn standard_wallet_search() {
        let keys = WalletKeys::restore(TEST_PHRASE).unwrap();

        let mut engine = VanityEngine::new(keys.public_key(), String::new()).unwrap();

        let state = engine.step(128).unwrap();

        assert!(state.found);

        assert_eq!(state.attempts, 1);

        assert_eq!(state.wallet_id, Some(STANDARD_ID));

        assert_eq!(
            state.candidate,
            "UQAa7ATvJFkxQN73j8_PiZeEb5-yFPvs7JDHzQfsHGAhO3kg"
        );
    }

    #[test]
    fn real_vanity_match() {
        let keys = WalletKeys::restore(TEST_PHRASE).unwrap();

        let public_key = keys.public_key();

        let id = custom_wallet_id(666).unwrap();

        let target = derive_address(&public_key, id).unwrap();

        let suffix = target[target.len() - 4..].to_owned();

        let mut engine = VanityEngine::new(public_key, suffix.clone()).unwrap();

        engine.offset = 666;

        let state = engine.step(128).unwrap();

        assert!(state.found);

        assert_eq!(state.attempts, 1);

        assert!(state.candidate.ends_with(&suffix));

        assert_eq!(state.wallet_id, Some(id));

        assert_eq!(state.candidate, target);

        // A completed search must not
        // continue consuming attempts.

        let next = engine.step(128).unwrap();

        assert_eq!(next.attempts, state.attempts);
    }

    #[test]
    fn budget_exhaustion() {
        let keys = WalletKeys::restore(TEST_PHRASE).unwrap();

        let public_key = keys.public_key();

        let candidate = derive_address(&public_key, custom_wallet_id(0).unwrap()).unwrap();

        let suffix = if candidate.ends_with("A") { "B" } else { "A" };

        let mut engine = VanityEngine::new(public_key, suffix.to_owned()).unwrap();

        engine.offset = 0;
        engine.budget = 1;

        let state = engine.step(128).unwrap();

        assert!(!state.found);
        assert!(state.exhausted);

        assert_eq!(state.attempts, 1);
        assert_eq!(state.wallet_id, None);
    }
}
