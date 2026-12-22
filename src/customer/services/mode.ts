// Explicit env selects the data source. Production defaults to API, never to demo.
const mode = import.meta.env.VITE_CUSTOMER_MODE ?? (import.meta.env.DEV ? "demo" : "live");
export const modeError = mode !== "demo" && mode !== "live" ? "VITE_CUSTOMER_MODE phải là demo hoặc live." : "";
export const liveMode = mode !== "demo";
export const apiUrl = import.meta.env.VITE_API_BASE_URL as string | undefined;
