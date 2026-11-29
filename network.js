const API = "https://toncenter.com";

const USDT_MASTER =
  "EQCxE6mUtQJKFnGfaROTKOt1lZbDiiX1kCixRv7Nw2Id_sDs";

function rawAddress(address) {

  if (typeof address !== "string") {
    throw new Error("Invalid address");
  }

  if (/^0:[a-fA-F0-9]{64}$/.test(address)) {
    return address.toLowerCase();
  }

  if (!/^[A-Za-z0-9_+/-]{48}$/.test(address)) {
    throw new Error("Invalid address");
  }

  const bytes = Uint8Array.from(
    atob(
      address.replace(/-/g, "+")
             .replace(/_/g, "/")
    ),
    c => c.charCodeAt(0)
  );

  if (
    bytes.length !== 36 ||
    bytes[1] !== 0 ||
    ![0x11, 0x51].includes(bytes[0])
  ) {
    throw new Error("Unsupported address");
  }

  let crc = 0;

  for (const byte of bytes.slice(0, 34)) {

    crc ^= byte << 8;

    for (let i = 0; i < 8; i++) {

      crc = crc & 0x8000

        ? ((crc << 1) ^ 0x1021) & 0xffff

        : (crc << 1) & 0xffff;
    }
  }

  if (
    crc !== ((bytes[34] << 8) | bytes[35])
  ) {
    throw new Error("Invalid checksum");
  }

  return "0:" + Array.from(
    bytes.slice(2, 34),
    byte => byte.toString(16).padStart(2, "0")
  ).join("");
}

function amount(value) {

  if (
    Number.isSafeInteger(value) &&
    value >= 0
  ) {
    value = String(value);
  }

  if (
    typeof value !== "string" ||
    !/^\d{1,40}$/.test(value)
  ) {
    throw new Error("Invalid balance");
  }

  return BigInt(value).toString();
}

async function apiRequest(path, env, body) {

  const headers = {
    "Accept": "application/json"
  };

  if (env?.TONCENTER_API_KEY) {

    headers["X-API-Key"] =
      env.TONCENTER_API_KEY;
  }

  if (body) {

    headers["Content-Type"] =
      "application/json";
  }

  const response = await fetch(API + path, {

    method: body ? "POST" : "GET",

    headers,

    body: body
      ? JSON.stringify(body)
      : undefined,

    redirect: "manual",

    signal: AbortSignal.timeout(15000)
  });

  if (!response.ok) {
    throw new Error("HTTP_" + response.status);
  }

  return await response.json();
}

/* Native GRAM balance */

async function gramBalance(address, env) {

  const data = await apiRequest(

    "/api/v2/getAddressInformation?address=" + encodeURIComponent(address), env
  );

  if (data.ok !== true || !data.result) {
    throw new Error("Invalid account data");
  }

  return {

    balance: amount(data.result.balance),

    state: data.result.state
  };
}

/* Official USDT balance */

async function usdtBalance(address, env) {

  const query = new URLSearchParams({

    owner_address: address,

    jetton_address: USDT_MASTER,

    limit: "2"
  });

  const data = await apiRequest(

    "/api/v3/jetton/wallets?" + query,

    env
  );

  if (!Array.isArray(data.jetton_wallets)) {
    throw new Error("Invalid jetton data");
  }

  const wallets = data.jetton_wallets;

  if (wallets.length === 0) {

    return {
      balance: "0",
      wallet: null
    };
  }

  if (wallets.length !== 1) {
    throw new Error("Unexpected jetton wallets");
  }

  const wallet = wallets[0];

  if (
    rawAddress(wallet.owner) !==
      rawAddress(address) ||

    rawAddress(wallet.jetton) !==
      rawAddress(USDT_MASTER)
  ) {
    throw new Error("Jetton identity mismatch");
  }

  return {

    balance: amount(wallet.balance),

    wallet: rawAddress(wallet.address)
  };
}

function json(value, status = 200) {

  return new Response(

    JSON.stringify(value),

    {
      status,

      headers: {
        "Content-Type": "application/json",
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff"
      }
    }
  );
}

export async function handleNetwork(
  request,
  env
) {

  const url = new URL(request.url);

  if (
    url.pathname === "/api/wallet-state" ||
    url.pathname === "/api/estimate-fee"
  ) {
    return transferAPI(request, env);
  }


  if (
    url.pathname !== "/api/balances" ||
    request.method !== "GET"
  ) {

    return json({
      error: "Not found"
    }, 404);
  }

  let address;

  try {

    address = rawAddress(
      url.searchParams.get("address")
    );

  } catch {

    return json({
      error: "Invalid address"
    }, 400);
  }

  let gram = null;
  let usdt = null;
  const diagnostics = {};

  try {

    gram = await gramBalance(address, env);

  } catch (error) {
    const code = String(error?.message || "");
    diagnostics.gram = /^HTTP_\d{3}$/.test(code)
      ? code
      : "API_ERROR";
    console.warn("GRAM ERROR:", error?.name, error?.message);
  }

  // Respect unauthenticated API rate limits.

  if (!env?.TONCENTER_API_KEY) {

    await new Promise(
      resolve => setTimeout(resolve, 1100)
    );
  }

  try {

    usdt = await usdtBalance(address, env);

  } catch (error) {
    const code = String(error?.message || "");
    diagnostics.usdt = /^HTTP_\d{3}$/.test(code)
      ? code
      : "API_ERROR";
    console.warn("USDT ERROR:", error?.name, error?.message);
  }

  return json({

    network: -239,

    address,

    gram,

    usdt,

    diagnostics,
    updated_at: Date.now()

  }, gram || usdt ? 200 : 503);
}


/* KRYNT_TRANSFER_API */

function feeUnits(value) {

  if (
    Number.isSafeInteger(value) &&
    value >= 0
  ) {
    return BigInt(value);
  }

  if (
    typeof value === "string" &&
    /^\d{1,30}$/.test(value)
  ) {
    return BigInt(value);
  }

  throw new Error("Invalid fee");
}

function validBOC(value) {

  return typeof value === "string" &&
    value.length > 0 &&
    value.length <= 20000 &&
    /^[A-Za-z0-9+/]+={0,2}$/.test(value);
}

async function transferAPI(request, env) {

  const url = new URL(request.url);

  try {

    if (
      url.pathname === "/api/wallet-state" &&
      request.method === "GET"
    ) {

      const address = rawAddress(
        url.searchParams.get("address")
      );

      const data = await apiRequest(
        "/api/v2/getWalletInformation?address=" + encodeURIComponent(address), env
      );

      const r = data.result;

      if (!data.ok || !r) {
        throw new Error("Wallet unavailable");
      }

      const state = r.account_state;

      if (
        !["active", "uninitialized"].includes(state)
      ) {
        throw new Error("Unsupported wallet state");
      }

      const deploy = state === "uninitialized";

      let seqno = 0;
      let walletId = null;

      if (!deploy) {

        const type = String(r.wallet_type)
          .toLowerCase()
          .replace(/[^a-z0-9]/g, "");

        if (
          r.wallet !== true ||
          !["walletv5r1", "v5r1"].includes(type) ||
          r.is_signature_allowed !== true ||
          !Number.isInteger(r.seqno) ||
          r.seqno < 0 ||
          r.seqno > 4294967295 ||
          !Number.isInteger(r.wallet_id) ||
          r.wallet_id < -2147483648 ||
          r.wallet_id > 4294967295
        ) {
          throw new Error("Invalid wallet state");
        }

        seqno = r.seqno;
        walletId = r.wallet_id | 0;
      }

      return json({

        network: -239,

        address,

        seqno,

        wallet_id: walletId,

        balance: amount(r.balance),

        deploy
      });
    }

    if (
      url.pathname === "/api/estimate-fee" &&
      request.method === "POST"
    ) {

      const text = await request.text();

      if (text.length > 45000) {
        throw new Error("Request too large");
      }

      const input = JSON.parse(text);

      const params = {

        address: rawAddress(input.address),

        body: input.body,

        ignore_chksig: true
      };

      if (!validBOC(params.body)) {
        throw new Error("Invalid body");
      }

      if (
        input.init_code !== undefined ||
        input.init_data !== undefined
      ) {

        if (
          !validBOC(input.init_code) ||
          !validBOC(input.init_data)
        ) {
          throw new Error("Invalid StateInit");
        }

        params.init_code = input.init_code;
        params.init_data = input.init_data;
      }

      const response = await apiRequest(
        "/api/v2/estimateFee",
        env,
        params
      );

      if (!response.ok) {
        throw new Error("Estimation failed");
      }

      const fees = response.result?.source_fees;

      if (!fees) {
        throw new Error("Fees unavailable");
      }

      const total = [

        fees.in_fwd_fee,
        fees.storage_fee,
        fees.gas_fee,
        fees.fwd_fee

      ].reduce(
        (sum, value) => sum + feeUnits(value),
        0n
      );

      return json({

        network: -239,

        estimated_fee: total.toString()
      });
    }

    return json({ error: "Not found" }, 404);

  } catch {

    return json({
      error: "Transaction preview unavailable"
    }, 422);
  }
}

/* KRYNT_NETWORK_FIX_R041 */
