export { auth as proxy } from "@/auth";

// These entry points check availability before calling auth() themselves.
// Keep the session lookup out of paused requests, including signed-in ones.
// History and individual job status routes still use the session proxy.
export const config = {
  matcher: ["/((?!\\.well-known/|api/(?:generate|upload|checkout)/?$|_next|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest)).*)"],
};
