import NextAuth from "next-auth";
import Credentials from "next-auth/providers/credentials";
import bcrypt from "bcryptjs";
import { getSql, ensureSchema } from "./db";

// Bootstrap schema (including users table + admin seed) once per process
let schemaReady: Promise<void> | null = null;
function ready() {
  if (!schemaReady) schemaReady = ensureSchema();
  return schemaReady;
}

export const { handlers, auth, signIn, signOut } = NextAuth({
  providers: [
    Credentials({
      credentials: {
        email: { label: "Email" },
        password: { label: "Password", type: "password" },
      },
      async authorize(credentials) {
        if (!credentials?.email || !credentials?.password) return null;

        await ready();
        const sql = getSql();
        const rows = await sql<
          { id: string; email: string; name: string; password_hash: string; is_admin: boolean }[]
        >`SELECT id, email, name, password_hash, is_admin FROM users WHERE email = ${credentials.email as string}`;

        const user = rows[0];
        if (!user) return null;

        const valid = await bcrypt.compare(credentials.password as string, user.password_hash);
        if (!valid) return null;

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
