import crypto from "node:crypto";
import { env } from "../../config/env.js";
import { hmacSha256Hex, safeCompareHex } from "../../infra/crypto.js";
import type { IPaymentGateway } from "../../shared/ports.js";

function hmacSha512Hex(secret: string, data: string): string {
  return crypto.createHmac("sha512", secret).update(data, "utf8").digest("hex");
}

function formatVnpayDate(d = new Date()): string {
  const vn = new Date(d.getTime() + 7 * 60 * 60 * 1000);
  const pad = (n: number) => String(n).padStart(2, "0");
  return (
    `${vn.getUTCFullYear()}${pad(vn.getUTCMonth() + 1)}${pad(vn.getUTCDate())}` +
    `${pad(vn.getUTCHours())}${pad(vn.getUTCMinutes())}${pad(vn.getUTCSeconds())}`
  );
}

/** Extract TC-YYYY-XXXXXXXX (or TCYYYYXXXXXXXX without hyphens from VN bank memos). */
export function extractOrderCodeFromBankContent(raw?: string | null): string | null {
  if (!raw) return null;
  const upper = raw.toUpperCase();
  const hyphenMatch = upper.match(/TC-\d{4}-[A-F0-9]{6,12}/);
  if (hyphenMatch) return hyphenMatch[0];
  const compactMatch = upper.match(/TC(\d{4})([A-F0-9]{8})/);
  if (compactMatch) return `TC-${compactMatch[1]}-${compactMatch[2]}`;
  return null;
}

class BaseSandboxGateway implements IPaymentGateway {
  constructor(public readonly code: IPaymentGateway["code"]) {}

  async createPayment(input: {
    orderId: string;
    orderCode: string;
    amount: number;
    idempotencyKey: string;
    returnUrl?: string;
  }) {
    if (this.code === "VNPAY" && env.vnpayTmnCode && env.vnpayHashSecret.length >= 16 && !env.allowSandboxPayment) {
      const gatewayRef = `${input.orderCode}-${Date.now().toString().slice(-6)}`;
      const vnpParams: Record<string, string> = {
        vnp_Amount: String(Math.round(input.amount) * 100),
        vnp_Command: "pay",
        vnp_CreateDate: formatVnpayDate(),
        vnp_CurrCode: "VND",
        vnp_IpAddr: "127.0.0.1",
        vnp_Locale: "vn",
        vnp_OrderInfo: `Thanh toan don hang ${input.orderCode}`,
        vnp_OrderType: "other",
        vnp_ReturnUrl: input.returnUrl || `${env.corsOrigins[0] || "http://localhost:5173"}/my-orders`,
        vnp_TmnCode: env.vnpayTmnCode,
        vnp_TxnRef: input.orderCode,
        vnp_Version: "2.1.0",
      };
      const sortedKeys = Object.keys(vnpParams).sort();
      const queryStr = sortedKeys
        .map((k) => `${k}=${encodeURIComponent(vnpParams[k]).replace(/%20/g, "+")}`)
        .join("&");
      const secureHash = hmacSha512Hex(env.vnpayHashSecret, queryStr);
      return {
        paymentUrl: `${env.vnpayUrl}?${queryStr}&vnp_SecureHash=${secureHash}`,
        qrPayload: `VNPAY|${input.orderCode}|${Math.round(input.amount)}`,
        gatewayRef,
      };
    }

    if (
      this.code === "MOMO" &&
      env.momoPartnerCode &&
      env.momoAccessKey &&
      env.momoSecretKey &&
      !env.allowSandboxPayment
    ) {
      const gatewayRef = `MOMO-${input.orderCode}-${Date.now().toString().slice(-5)}`;
      const requestId = input.idempotencyKey;
      const orderInfo = `Thanh toan don hang ${input.orderCode}`;
      const redirectUrl = input.returnUrl || `${env.corsOrigins[0] || "http://localhost:5173"}/my-orders`;
      const ipnUrl = `${env.corsOrigins[0] || "http://localhost:5173"}/api/payments/ipn`;
      const rawSig =
        `accessKey=${env.momoAccessKey}&amount=${Math.round(input.amount)}&extraData=` +
        `&ipnUrl=${ipnUrl}&orderId=${input.orderCode}&orderInfo=${orderInfo}` +
        `&partnerCode=${env.momoPartnerCode}&redirectUrl=${redirectUrl}&requestId=${requestId}&requestType=captureWallet`;
      const signature = hmacSha256Hex(env.momoSecretKey, rawSig);
      try {
        const resp = await fetch(env.momoEndpoint, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            partnerCode: env.momoPartnerCode,
            requestId,
            amount: Math.round(input.amount),
            orderId: input.orderCode,
            orderInfo,
            redirectUrl,
            ipnUrl,
            requestType: "captureWallet",
            extraData: "",
            lang: "vi",
            signature,
          }),
          signal: AbortSignal.timeout(8000),
        });
        const momoRes = (await resp.json().catch(() => ({}))) as { payUrl?: string; qrCodeUrl?: string };
        if (momoRes.payUrl) {
          return {
            paymentUrl: momoRes.payUrl,
            qrPayload: momoRes.qrCodeUrl || momoRes.payUrl,
            gatewayRef,
          };
        }
      } catch {
        // Fallback safely to internal URL session if external MoMo sandbox is unreachable
      }
    }

    const gatewayRef = `${this.code}-${Date.now()}`;
    const sig = hmacSha256Hex(
      env.vnpayHashSecret,
      `${input.orderCode}|${gatewayRef}|${Math.round(input.amount)}|Success`,
    );
    const paymentUrl = `/payment/sandbox?orderCode=${encodeURIComponent(input.orderCode)}&gateway=${this.code}&amount=${Math.round(input.amount)}&ref=${gatewayRef}&sig=${sig}`;
    return {
      paymentUrl,
      qrPayload: `TEECRAFT|${this.code}|${input.orderCode}|${Math.round(input.amount)}`,
      gatewayRef,
    };
  }

  verifyIpnSignature(payload: Record<string, unknown>, signature: string): boolean {
    if (this.code === "VNPAY" && typeof payload.vnp_TxnRef === "string" && env.vnpayHashSecret) {
      const sorted = Object.keys(payload)
        .filter((k) => k.startsWith("vnp_") && k !== "vnp_SecureHash" && k !== "vnp_SecureHashType")
        .sort()
        .map((k) => `${k}=${encodeURIComponent(String(payload[k] ?? "")).replace(/%20/g, "+")}`)
        .join("&");
      return safeCompareHex(hmacSha512Hex(env.vnpayHashSecret, sorted).toLowerCase(), signature.toLowerCase());
    }
    const orderCode = String(payload.orderCode || "");
    const gatewayTxnId = String(payload.gatewayTxnId || "");
    const amount = Math.round(Number(payload.amount || 0));
    const status = String(payload.status || "");
    const expected = hmacSha256Hex(
      env.vnpayHashSecret,
      `${orderCode}|${gatewayTxnId}|${amount}|${status}`,
    );
    return safeCompareHex(expected, signature);
  }

  async refundTransaction(input: {
    gatewayTxnId: string;
    amount: number;
    idempotencyKey: string;
    refundType: "FULL" | "PARTIAL";
  }) {
    if (input.idempotencyKey.includes("FAIL_SIM")) {
      return {
        ok: false,
        error: "VNPAY_SANDBOX_TEMPORARY_ERROR",
        raw: {
          vnp_Command: "refund",
          vnp_RequestId: input.idempotencyKey,
          vnp_ResponseCode: "99",
          vnp_Message: "Simulated gateway timeout",
        },
      };
    }
    const gatewayRefundTxnId = `RF-${this.code}-${Date.now().toString().slice(-6)}`;
    return {
      ok: true,
      gatewayRefundTxnId,
      raw: {
        vnp_Command: "refund",
        vnp_RequestId: input.idempotencyKey,
        vnp_TxnRef: input.gatewayTxnId,
        vnp_Amount: Math.round(input.amount * 100),
        vnp_TransactionType: input.refundType === "FULL" ? "02" : "03",
        vnp_ResponseCode: "00",
        vnp_TransactionNo: gatewayRefundTxnId,
      },
    };
  }
}

const gateways: Record<IPaymentGateway["code"], IPaymentGateway> = {
  VNPAY: new BaseSandboxGateway("VNPAY"),
  MOMO: new BaseSandboxGateway("MOMO"),
  VIETQR: new BaseSandboxGateway("VIETQR"),
  COD: new BaseSandboxGateway("COD"),
  MOCK_SANDBOX: new BaseSandboxGateway("MOCK_SANDBOX"),
};

export function getPaymentGateway(code: string): IPaymentGateway {
  const upper = code.toUpperCase() as IPaymentGateway["code"];
  return gateways[upper] || gateways.VNPAY;
}

export function computeIpnSignature(input: {
  orderCode: string;
  gatewayTxnId: string;
  amount: number;
  status: string;
}): string {
  return hmacSha256Hex(
    env.vnpayHashSecret,
    `${input.orderCode}|${input.gatewayTxnId}|${Math.round(input.amount)}|${input.status}`,
  );
}
