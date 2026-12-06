import NextAuth, { CredentialsSignin } from "next-auth";
import Credentials from "next-auth/providers/credentials";
import bcrypt from "bcryptjs";
import { getSql, ensureSchema } from "./db";

// Bootstrap schema (including users table + admin seed) once per process
let schemaReady: Promise<void> | null = null;
function ready() {
  if (!schemaReady) schemaReady = ensureSchema();
  return schemaReady;
}

/**
 * `authorize` returning null collapses every failure into one opaque
 * `CredentialsSignin`. Throwing a subclass instead puts `code` in the redirect
 * URL (`/login?error=CredentialsSignin&code=...`) so the login screen can say
 * which half was wrong.
 *
 * Auth.js warns that this allows account enumeration. It is an accepted
 * trade-off here: the signup route already answers "Email already registered"
 * with a 409, so an address can be probed either way, and telling someone their
 * account does not exist is worth more than the secrecy it costs.
 */
class UserNotFound extends CredentialsSignin {
  code = "user_not_found";
}

class WrongPassword extends CredentialsSignin {
  code = "wrong_password";
}

class MissingCredentials extends CredentialsSignin {
  code = "missing_credentials";
}

export const { handlers, auth, signIn, signOut } = NextAuth({
  providers: [
    Credentials({
      credentials: {
        email: { label: "Email" },
        password: { label: "Password", type: "password" },
      },
      async authorize(credentials) {
        if (!credentials?.email || !credentials?.password) throw new MissingCredentials();

        // Signup and the password-reset routes both store and look up
        // `email.trim().toLowerCase()`. Matching that here is what makes
        // "Bhavik.Rupa89@gmail.com" find the row stored as all lowercase —
        // without it a single capital letter reads as a wrong password.
        const email = (credentials.email as string).trim().toLowerCase();

        await ready();
        const sql = getSql();
        const rows = await sql<
          { id: string; email: string; name: string; password_hash: string; is_admin: boolean }[]
        >`SELECT id, email, name, password_hash, is_admin FROM users WHERE lower(email) = ${email}`;

        const user = rows[0];
        if (!user) throw new UserNotFound();

        const valid = await bcrypt.compare(credentials.password as string, user.password_hash);
        if (!valid) throw new WrongPassword();

        return { id: user.id, email: user.email, name: user.name, isAdmin: user.is_admin };
      },
    }),
  ],
  callbacks: {
    jwt({ token, user }) {
      if (user) {
        token.id = user.id as string;
        token.isAdmin = (user as { isAdmin?: boolean }).isAdmin ?? false;
      }
      return token;
    },
    session({ session, token }) {
      if (session.user) {
        session.user.id = token.id as string;
        (session.user as { isAdmin?: boolean }).isAdmin = token.isAdmin as boolean;
      }
      return session;
    },
  },
  pages: { signIn: "/login" },
  session: { strategy: "jwt" },
});
