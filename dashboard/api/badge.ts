import fs from "node:fs";
import path from "node:path";
import type { IncomingMessage, ServerResponse } from "node:http";
import {
  Account,
  Address,
  BASE_FEE,
  Contract,
  Networks,
  TransactionBuilder,
  rpc,
  scValToNative,
} from "@stellar/stellar-sdk";

const ZERO_ACCOUNT =
  "GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF";
const CONTRACT_ID_RE = /^C[A-Z2-7]{55}$/;

interface PublicConfig {
  rpcUrl: string;
  networkPassphrase: string;
  guardianContractId: string;
}

function loadConfig(): PublicConfig {
  const candidates = [
    path.resolve(process.cwd(), "public/config.json"),
    path.resolve(process.cwd(), "dashboard/public/config.json"),
  ];
  for (const p of candidates) {
    if (fs.existsSync(p)) {
      const parsed = JSON.parse(fs.readFileSync(p, "utf8")) as PublicConfig;
      if (parsed.rpcUrl && parsed.guardianContractId) {
        return parsed;
      }
    }
  }
  return {
    rpcUrl: "https://soroban-testnet.stellar.org",
    networkPassphrase: Networks.TESTNET,
    guardianContractId:
      "CAX2PQGS7FHYX3AGLWWZBE66SC5SBZHLMWP3PGDOBSV72UMQSLQ3EQ6B",
  };
}

async function simulateRead<T>(
  server: rpc.Server,
  passphrase: string,
  contractId: string,
  method: string,
  args: Parameters<Contract["call"]>[1][] = []
): Promise<T | null> {
  const contract = new Contract(contractId);
  const source = new Account(ZERO_ACCOUNT, "0");
  const tx = new TransactionBuilder(source, {
    fee: BASE_FEE,
    networkPassphrase: passphrase,
  })
    .addOperation(contract.call(method, ...args))
    .setTimeout(15)
    .build();

  const sim = await server.simulateTransaction(tx);
  if (rpc.Api.isSimulationError(sim) || !sim.result) {
    return null;
  }
  return scValToNative(sim.result.retval) as T;
}

type BadgeState = "armed" | "lockdown" | "unregistered" | "generic";

function renderBadgeSvg(state: BadgeState): string {
  const statusMap: Record<
    BadgeState,
    { label: string; dot: string; text: string; bg: string; border: string; pillW: number }
  > = {
    armed: {
      label: "Armed",
      dot: "#22C55E",
      text: "#22C55E",
      bg: "#0F2217",
      border: "#1C452C",
      pillW: 62,
    },
    lockdown: {
      label: "Lockdown",
      dot: "#E5484D",
      text: "#E5484D",
      bg: "#261213",
      border: "#4F2124",
      pillW: 80,
    },
    unregistered: {
      label: "Unregistered",
      dot: "#8A938E",
      text: "#8A938E",
      bg: "#1A1E1C",
      border: "#2B312E",
      pillW: 96,
    },
    generic: {
      label: "Soroban",
      dot: "#22C55E",
      text: "#22C55E",
      bg: "#0F2217",
      border: "#1C452C",
      pillW: 72,
    },
  };

  const s = statusMap[state];
  const leftW = 154;
  const totalW = leftW + s.pillW + 10;
  const pillX = leftW;

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${totalW}" height="32" viewBox="0 0 ${totalW} 32" role="img" aria-label="Secured by Warden: ${s.label}">
  <rect x="0.5" y="0.5" width="${totalW - 1}" height="31" rx="7.5" fill="#141716" stroke="#232826" />
  <g transform="translate(10, 7)">
    <path d="M5 1.5L7.4 5.5H10.6L13 1.5L14 7.5C14 12.2 11.4 15.6 9 16.8C6.6 15.6 4 12.2 4 7.5L5 1.5Z" fill="#E8ECE9" />
    <circle cx="7.4" cy="9.5" r="0.9" fill="#0B0D0C" />
    <circle cx="10.6" cy="9.5" r="0.9" fill="#0B0D0C" />
  </g>
  <text x="32" y="20" fill="#E8ECE9" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Inter, sans-serif" font-size="12" font-weight="500">Secured by Warden</text>
  <rect x="${pillX}" y="6" width="${s.pillW}" height="20" rx="4" fill="${s.bg}" stroke="${s.border}" />
  <circle cx="${pillX + 10}" cy="16" r="3" fill="${s.dot}" />
  <text x="${pillX + 18}" y="20" fill="${s.text}" font-family="ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace" font-size="11" font-weight="500">${s.label}</text>
</svg>`;
}

export default async function handler(
  req: IncomingMessage,
  res: ServerResponse
): Promise<void> {
  const host = req.headers.host ?? "warden.cefo.dev";
  const url = new URL(req.url ?? "/api/badge", `https://${host}`);
  const wardParam = (url.searchParams.get("ward") ?? "").trim().toUpperCase();

  let state: BadgeState = "generic";

  if (wardParam) {
    if (!CONTRACT_ID_RE.test(wardParam)) {
      state = "unregistered";
    } else {
      try {
        const cfg = loadConfig();
        const server = new rpc.Server(cfg.rpcUrl);
        const passphrase = cfg.networkPassphrase || Networks.TESTNET;

        const timeout = new Promise<null>((resolve) =>
          setTimeout(() => resolve(null), 5000)
        );

        const check = (async (): Promise<BadgeState> => {
          const wardRec = await simulateRead<unknown>(
            server,
            passphrase,
            cfg.guardianContractId,
            "get_ward",
            [Address.fromString(wardParam).toScVal()]
          );
          if (!wardRec) return "unregistered";

          const paused = await simulateRead<boolean>(
            server,
            passphrase,
            wardParam,
            "is_paused"
          );
          return paused ? "lockdown" : "armed";
        })();

        const resolved = await Promise.race([check, timeout]);
        state = resolved ?? "armed";
      } catch {
        state = "generic";
      }
    }
  }

  const svg = renderBadgeSvg(state);
  res.writeHead(200, {
    "Content-Type": "image/svg+xml; charset=utf-8",
    "Cache-Control": "public, s-maxage=30, stale-while-revalidate=60",
    "Access-Control-Allow-Origin": "*",
  });
  res.end(svg);
}
