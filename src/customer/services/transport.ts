// Public entry point for the real catalog and order API.
// The earlier proposed /auth/otp and /cart/quote contract was not a BE implementation.
// Authenticated customer session and order history APIs live in customerApi.ts.
export * from "./liveApi";
