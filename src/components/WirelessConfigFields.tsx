"use client";

export interface WirelessConfigValues {
  ipAddress: string;
  subnetMask: string;
  gateway: string;
  macAddress: string;
  antennaPower: string;
  wirelessMode: string;
  ssid: string;
  encryption: string;
  frequency: string;
  channelWidth: string;
  countryCode: string;
}

export const EMPTY_WIRELESS_CONFIG: WirelessConfigValues = {
  ipAddress: "",
  subnetMask: "",
  gateway: "",
  macAddress: "",
  antennaPower: "",
  wirelessMode: "bridge",
  ssid: "",
  encryption: "WPA2-AES",
  frequency: "",
  channelWidth: "40 MHz",
  countryCode: "",
};

const WIRELESS_MODES = [
  { value: "bridge", label: "Bridge" },
  { value: "ap_bridge", label: "AP Bridge" },
  { value: "station_bridge", label: "Station Bridge" },
  { value: "ptp", label: "PtP" },
  { value: "ptmp", label: "PtMP" },
  { value: "station", label: "Station" },
];

const CHANNEL_WIDTHS = [
  "10 MHz",
  "20 MHz",
  "30 MHz",
  "40 MHz",
  "50 MHz",
  "60 MHz",
  "80 MHz",
];

const ENCRYPTION_OPTIONS = ["WPA2-AES", "WPA2-PSK", "WPA3", "None"];

export function WirelessConfigFields({
  idPrefix,
  showNetwork,
  showWireless,
  values,
  onChange,
}: {
  idPrefix: string;
  showNetwork: boolean;
  showWireless: boolean;
  values: WirelessConfigValues;
  onChange: (patch: Partial<WirelessConfigValues>) => void;
}) {
  if (!showNetwork && !showWireless) return null;

  return (
    <div className="space-y-3 rounded-lg border border-slate-200 bg-slate-50/70 p-3">
      {showNetwork ? (
        <div>
          <div className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
            Network Addressing
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label
                htmlFor={`${idPrefix}-ip`}
                className="mb-1 block text-xs font-medium text-slate-700"
              >
                IP Address
              </label>
              <input
                id={`${idPrefix}-ip`}
                value={values.ipAddress}
                onChange={(e) => onChange({ ipAddress: e.target.value })}
                placeholder="e.g. 192.168.1.20"
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-mono text-sm"
              />
            </div>
            <div>
              <label
                htmlFor={`${idPrefix}-mask`}
                className="mb-1 block text-xs font-medium text-slate-700"
              >
                Subnet Mask
              </label>
              <input
                id={`${idPrefix}-mask`}
                value={values.subnetMask}
                onChange={(e) => onChange({ subnetMask: e.target.value })}
                placeholder="e.g. 255.255.255.0"
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-mono text-sm"
              />
            </div>
            <div>
              <label
                htmlFor={`${idPrefix}-gw`}
                className="mb-1 block text-xs font-medium text-slate-700"
              >
                Gateway
              </label>
              <input
                id={`${idPrefix}-gw`}
                value={values.gateway}
                onChange={(e) => onChange({ gateway: e.target.value })}
                placeholder="e.g. 192.168.1.1"
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-mono text-sm"
              />
            </div>
            <div>
              <label
                htmlFor={`${idPrefix}-mac`}
                className="mb-1 block text-xs font-medium text-slate-700"
              >
                MAC Address
              </label>
              <input
                id={`${idPrefix}-mac`}
                value={values.macAddress}
                onChange={(e) => onChange({ macAddress: e.target.value })}
                placeholder="e.g. AA:BB:CC:DD:EE:FF"
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-mono text-sm"
              />
            </div>
          </div>
        </div>
      ) : null}

      {showWireless ? (
        <div className={showNetwork ? "border-t border-slate-200 pt-3" : ""}>
          <div className="mb-2 flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wide text-violet-700">
              Wireless Radio Settings
            </span>
            <span className="text-[10px] text-slate-400">
              Passwords &amp; credentials are intentionally omitted
            </span>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label
                htmlFor={`${idPrefix}-ssid`}
                className="mb-1 block text-xs font-medium text-slate-700"
              >
                SSID
              </label>
              <input
                id={`${idPrefix}-ssid`}
                value={values.ssid}
                onChange={(e) => onChange({ ssid: e.target.value })}
                placeholder="e.g. Backhaul-POP-Tower1"
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-mono text-sm"
              />
            </div>
            <div>
              <label
                htmlFor={`${idPrefix}-mode`}
                className="mb-1 block text-xs font-medium text-slate-700"
              >
                Mode
              </label>
              <select
                id={`${idPrefix}-mode`}
                value={values.wirelessMode}
                onChange={(e) => onChange({ wirelessMode: e.target.value })}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm"
              >
                <option value="">-- Select mode --</option>
                {WIRELESS_MODES.map((m) => (
                  <option key={m.value} value={m.value}>
                    {m.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label
                htmlFor={`${idPrefix}-freq`}
                className="mb-1 block text-xs font-medium text-slate-700"
              >
                Frequency
              </label>
              <input
                id={`${idPrefix}-freq`}
                value={values.frequency}
                onChange={(e) => onChange({ frequency: e.target.value })}
                placeholder="e.g. 5800 MHz"
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-mono text-sm"
              />
            </div>
            <div>
              <label
                htmlFor={`${idPrefix}-cw`}
                className="mb-1 block text-xs font-medium text-slate-700"
              >
                Channel Width
              </label>
              <select
                id={`${idPrefix}-cw`}
                value={values.channelWidth}
                onChange={(e) => onChange({ channelWidth: e.target.value })}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm"
              >
                <option value="">-- Select width --</option>
                {CHANNEL_WIDTHS.map((cw) => (
                  <option key={cw} value={cw}>
                    {cw}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label
                htmlFor={`${idPrefix}-power`}
                className="mb-1 block text-xs font-medium text-slate-700"
              >
                Antenna Power
              </label>
              <input
                id={`${idPrefix}-power`}
                value={values.antennaPower}
                onChange={(e) => onChange({ antennaPower: e.target.value })}
                placeholder="e.g. 25 dBm"
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-mono text-sm"
              />
            </div>
            <div>
              <label
                htmlFor={`${idPrefix}-enc`}
                className="mb-1 block text-xs font-medium text-slate-700"
              >
                Encryption
              </label>
              <select
                id={`${idPrefix}-enc`}
                value={values.encryption}
                onChange={(e) => onChange({ encryption: e.target.value })}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm"
              >
                <option value="">-- Select encryption --</option>
                {ENCRYPTION_OPTIONS.map((enc) => (
                  <option key={enc} value={enc}>
                    {enc}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label
                htmlFor={`${idPrefix}-cc`}
                className="mb-1 block text-xs font-medium text-slate-700"
              >
                Country Code
              </label>
              <input
                id={`${idPrefix}-cc`}
                value={values.countryCode}
                onChange={(e) => onChange({ countryCode: e.target.value })}
                placeholder="e.g. US, LB, DE"
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-mono text-sm"
              />
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
