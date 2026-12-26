import { cookies } from "next/headers";
import NextAuth from "next-auth";
import Google from "next-auth/providers/google";
import Credentials from "next-auth/providers/credentials";
import { createClient } from "@supabase/supabase-js";
import bcrypt from "bcryptjs";
import { OAuth2Client } from "google-auth-library";

declare module "next-auth" {
  interface User {
    billingVerified?: boolean;
  }
}
const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
);

async function registrationMarker() {
  try {
    const jar = await cookies();
    if (jar.get("ltx-metrics")?.value === "yes")
      jar.set("ltx-created", crypto.randomUUID(), {
        path: "/",
        maxAge: 300,
        sameSite: "lax",
        secure: true,
      });
  } catch {
    /* Registration must not depend on analytics. */
  }
}
export const { handlers, signIn, signOut, auth } = NextAuth({
  providers: [
    Google({
      clientId: process.env.GOOGLE_CLIENT_ID!,
      clientSecret: process.env.GOOGLE_CLIENT_SECRET!,
    }),
    Credentials({
      credentials: {
        email: { label: "Email", type: "email" },
        password: { label: "Password", type: "password" },
      },
      async authorize(credentials) {
        if (!credentials?.email || !credentials?.password) return null;
        const { data: user } = await supabase
          .from("users")
          .select("*")
          .eq("email", credentials.email)
          .single();
        if (!user) return null;
        const valid = await bcrypt.compare(
          credentials.password as string,
          user.password_hash,
        );
        if (!valid) return null;
        return { id: user.id, email: user.email, name: user.name };
      },
    }),
    Credentials({
      id: "google-one-tap",
      name: "Google One Tap",
      credentials: { credential: { type: "text" } },
      async authorize(credentials) {
        const token = credentials?.credential as string | undefined;
        if (!token) return null;
        try {
          const client = new OAuth2Client(process.env.GOOGLE_CLIENT_ID);
          const ticket = await client.verifyIdToken({
            idToken: token,
            audience: process.env.GOOGLE_CLIENT_ID,
          });
          const payload = ticket.getPayload();
          if (!payload?.email || payload.email_verified !== true) return null;

          const { data: existing } = await supabase
            .from("users")
            .select("id, email, name")
            .eq("email", payload.email)
            .single();

          if (!existing) {
            const { data: created } = await supabase
              .from("users")
              .insert({
                email: payload.email,
                name: payload.name ?? payload.email,
                avatar_url: payload.picture,
                provider: "google",
              })
              .select("id, email, name")
              .single();
            if (!created) return null;
            await registrationMarker();
            return { id: created.id, email: created.email, name: created.name };
          }

          return {
            id: existing.id,
            email: existing.email,
            name: existing.name,
          };
        } catch {
          return null;
        }
      },
    }),
  ],
  callbacks: {
    async signIn({ user, account }) {
      if (account?.provider === "google") {
        const { data } = await supabase
          .from("users")
          .select("id")
          .eq("email", user.email!)
          .single();
        if (!data) {
          const { error } = await supabase.from("users").insert({
            email: user.email,
            name: user.name,
            avatar_url: user.image,
            provider: "google",
          });
          if (!error) await registrationMarker();
        }
      }
      return true;
    },
    async jwt({ token, account, profile }) {
      if (account) {
        token.billingVerified =
          account.provider === "google-one-tap" ||
          (account.provider === "google" && profile?.email_verified === true);
      }
      return token;
    },
    async session({ session, token }) {
      const { data } = await supabase
        .from("users")
        .select("id")
        .eq("email", session.user.email!)
        .single();
      if (data) {
        session.user.id = String(data.id);
        session.user.billingVerified = token.billingVerified === true;
      }
      return session;
    },
  },
  pages: {
    signIn: "/sign-in",
  },
});
