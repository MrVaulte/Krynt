use base64::{
    Engine as _,
    engine::general_purpose::{STANDARD, STANDARD_NO_PAD, URL_SAFE_NO_PAD},
};

use rston::Wallet;
use rston::boc::Boc;
use rston::cell::CellBuilder;

use rston::models::{
    CurrencyCollection, OwnedRelaxedMessage, RelaxedIntMsgInfo, RelaxedMsgInfo, StdAddr,
};

use rston::wallet::{SendMsgFlags, WalletMessage, WalletVersion};

use crate::address;
use crate::keys::WalletKeys;

type TxResult<T> = Result<T, &'static str>;

pub(crate) fn parse_amount(value: &str) -> TxResult<u128> {
    let mut parts = value.trim().split('.');

    let whole = parts.next().ok_or("Invalid amount")?;

    let fraction = parts.next().unwrap_or("");

    if parts.next().is_some()
        || whole.is_empty()
        || whole.len() > 20
        || fraction.len() > 9
        || !whole.bytes().all(|b| b.is_ascii_digit())
        || !fraction.bytes().all(|b| b.is_ascii_digit())
    {
        return Err("Invalid amount");
    }

    let whole = whole.parse::<u128>().map_err(|_| "Invalid amount")?;

    let fraction = if fraction.is_empty() {
        0
    } else {
        fraction.parse::<u128>().map_err(|_| "Invalid fraction")?
            * 10u128.pow(9 - fraction.len() as u32)
    };

    let amount = whole
        .checked_mul(1_000_000_000)
        .and_then(|v| v.checked_add(fraction))
        .ok_or("Amount overflow")?;

    if amount == 0 || amount > u64::MAX as u128 {
        return Err("Amount out of range");
    }

    Ok(amount)
}

fn crc16(bytes: &[u8]) -> u16 {
    let mut crc = 0u16;

    for &byte in bytes {
        crc ^= (byte as u16) << 8;

        for _ in 0..8 {
            crc = if crc & 0x8000 != 0 {
                (crc << 1) ^ 0x1021
            } else {
                crc << 1
            };
        }
    }

    crc
}

fn destination(value: &str) -> TxResult<(StdAddr, bool)> {
    let value = value.trim();

    if value.len() != 48 {
        return Err("Invalid address length");
    }

    let bytes = URL_SAFE_NO_PAD
        .decode(value)
        .or_else(|_| STANDARD_NO_PAD.decode(value))
        .map_err(|_| "Invalid address encoding")?;

    if bytes.len() != 36 || bytes[1] != 0 || !matches!(bytes[0], 0x11 | 0x51) {
        return Err("Mainnet address required");
    }

    let expected = u16::from_be_bytes([bytes[34], bytes[35]]);

    if crc16(&bytes[..34]) != expected {
        return Err("Invalid checksum");
    }

    let hash: [u8; 32] = bytes[2..34]
        .try_into()
        .map_err(|_| "Invalid address hash")?;

    if hash.iter().all(|&b| b == 0) {
        return Err("Zero address rejected");
    }

    Ok((
        StdAddr::new(0, rston::cell::HashBytes(hash)),
        bytes[0] == 0x11,
    ))
}

fn gram_request(
    keys: &WalletKeys,
    wallet_id: i32,
    sender: &str,
    recipient: &str,
    amount: &str,
) -> TxResult<(Wallet, Vec<WalletMessage>)> {
    if !address::valid_wallet_id(wallet_id) {
        return Err("Invalid wallet ID");
    }

    let amount = parse_amount(amount)?;

    let (recipient, bounce) = destination(recipient)?;

    let wallet = Wallet::new_with_params(WalletVersion::V5R1, keys.keypair().clone(), 0, wallet_id)
        .map_err(|_| "Wallet construction failed")?;

    if wallet.address.display_base64_url(false).to_string() != sender {
        return Err("Sender mismatch");
    }

    if recipient == wallet.address {
        return Err("Self-transfer rejected");
    }

    let transfer = OwnedRelaxedMessage {
        info: RelaxedMsgInfo::Int(RelaxedIntMsgInfo {
            dst: recipient.into(),

            value: CurrencyCollection::new(amount),

            bounce,

            ..Default::default()
        }),

        init: None,

        body: Default::default(),

        layout: None,
    };

    let message = CellBuilder::build_from(transfer).map_err(|_| "Invalid transfer cell")?;

    let messages = vec![WalletMessage {
        mode: SendMsgFlags::PAY_FEE_SEPARATELY | SendMsgFlags::IGNORE_ERROR,

        msg: message,
    }];

    Ok((wallet, messages))
}

pub(crate) fn sign_gram(
    keys: &WalletKeys,
    wallet_id: i32,
    sender: &str,
    recipient: &str,
    amount: &str,
    seqno: u32,
    valid_until: u32,
    deploy: bool,
) -> TxResult<String> {
    if deploy && seqno != 0 {
        return Err("Invalid deployment sequence");
    }

    let (wallet, messages) = gram_request(keys, wallet_id, sender, recipient, amount)?;

    let signed = wallet
        .create_ext_in_msg(messages, seqno, valid_until, deploy)
        .map_err(|_| "Signing failed")?;

    Ok(STANDARD.encode(Boc::encode(signed)))
}

pub(crate) fn preview_gram(
    keys: &WalletKeys,
    wallet_id: i32,
    sender: &str,
    recipient: &str,
    amount: &str,
    seqno: u32,
    valid_until: u32,
    deploy: bool,
) -> TxResult<String> {
    if deploy && seqno != 0 {
        return Err("Invalid deployment sequence");
    }

    let (wallet, messages) = gram_request(keys, wallet_id, sender, recipient, amount)?;

    let unsigned = wallet
        .create_ext_in_body(valid_until, seqno, messages)
        .map_err(|_| "Body construction failed")?;

    // V5R1: append a dummy 512-bit signature.

    let mut builder = CellBuilder::new();

    builder
        .store_slice(unsigned.as_slice().map_err(|_| "Invalid body")?)
        .map_err(|_| "Body serialization failed")?;

    builder
        .store_raw(&[0u8; 64], 512)
        .map_err(|_| "Dummy signature failed")?;

    let body = builder.build().map_err(|_| "Preview construction failed")?;

    let mut result = serde_json::json!({
        "body": STANDARD.encode(Boc::encode(body)),
        "amount_nano": parse_amount(amount)?.to_string()
    });

    if deploy {
        let init = wallet.state_init().map_err(|_| "StateInit unavailable")?;

        let code = init.code.ok_or("Missing code")?;
        let data = init.data.ok_or("Missing data")?;

        result["init_code"] = serde_json::json!(STANDARD.encode(Boc::encode(code)));

        result["init_data"] = serde_json::json!(STANDARD.encode(Boc::encode(data)));
    }

    Ok(result.to_string())
}

#[cfg(test)]
mod tests {

    use super::*;

    // PUBLIC TEST VECTOR. NEVER FUND.

    const PHRASE: &str = "open you repeat drift approve view between cover myth feed rice cloud library index chase crime minute roast vault error kid abandon velvet vacuum";

    const RECIPIENT: &str = "EQCxE6mUtQJKFnGfaROTKOt1lZbDiiX1kCixRv7Nw2Id_sDs";

    #[test]
    fn decimal_conversion() {
        assert_eq!(parse_amount("0.1").unwrap(), 100_000_000);

        assert_eq!(parse_amount("0.000000001").unwrap(), 1);

        assert!(parse_amount("0").is_err());
        assert!(parse_amount("-1").is_err());
        assert!(parse_amount("1e5").is_err());

        assert!(parse_amount("0.0000000001").is_err());
    }

    #[test]
    fn checksum_validation() {
        assert!(destination(RECIPIENT).is_ok());

        let mut damaged = RECIPIENT.to_owned();

        damaged.pop();
        damaged.push('A');

        assert!(destination(&damaged).is_err());
    }

    #[test]
    fn custom_wallet_deployment() {
        let keys = WalletKeys::restore(PHRASE).unwrap();

        let id = address::custom_wallet_id(666).unwrap();

        let sender = address::derive_address(&keys.public_key(), id).unwrap();

        let boc = sign_gram(&keys, id, &sender, RECIPIENT, "0.1", 0, 1_700_000_120, true).unwrap();

        let bytes = STANDARD.decode(boc).unwrap();

        assert!(Boc::decode(bytes).is_ok());
    }

    #[test]
    fn rejects_wrong_sender() {
        let keys = WalletKeys::restore(PHRASE).unwrap();

        assert!(
            sign_gram(
                &keys,
                address::STANDARD_ID,
                "invalid-sender",
                RECIPIENT,
                "0.1",
                0,
                1_700_000_120,
                true,
            )
            .is_err()
        );
    }
}
