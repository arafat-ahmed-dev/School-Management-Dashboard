import CredentialsProvider from "next-auth/providers/credentials";
import prisma from "../../../../../prisma";
import { verifyPassword } from "@/lib/hash";
import { NextAuthOptions } from "next-auth"; // ✅ Updated from bcrypt to argon2

if (!process.env.NEXTAUTH_URL) {
  process.env.NEXTAUTH_URL = process.env.VERCEL_URL
    ? `https://${process.env.VERCEL_URL}`
    : "https://schoolmanagement.arafatahmed.dev";
}

const authSecret = process.env.NEXTAUTH_SECRET;
if (!authSecret) {
  throw new Error("NEXTAUTH_SECRET must be configured.");
}

type UserType = "Admin" | "Student" | "Teacher" | "Parent";
type UserRole = "admin" | "student" | "teacher" | "parent";
type AuthCandidate = {
  user: {
    id: string;
    name: string;
    username: string;
    password: string;
    approved: string | null;
    email?: string | null;
    phone?: string | null;
  };
  role: UserRole;
};

const DEMO_ACCOUNTS: Record<UserRole, { username: string; password: string }> = {
  admin: { username: "admin_scl", password: "Admin@scl" },
  teacher: { username: "teacher_scl", password: "Teacher@scl" },
  student: { username: "student_scl", password: "Student@scl" },
  parent: { username: "parent_scl", password: "Parent@scl" },
};
const DEMO_LOGIN_ENABLED =
  process.env.NEXT_PUBLIC_ENABLE_DEMO_LOGIN === "true";

export const authOptions: NextAuthOptions = {
  session: { strategy: "jwt" },
  providers: [
    CredentialsProvider({
      name: "Credentials",
      credentials: {
        userType: { label: "User Type", type: "text", required: false },
        username: { label: "username", type: "text" },
        password: { label: "Password", type: "password" },
      },
      async authorize(credentials: any) {
        if (!credentials?.username || !credentials?.password) {
          throw new Error("All fields are required");
        }

        const { username, password } = credentials;
        const demoRole = (Object.keys(DEMO_ACCOUNTS) as UserRole[]).find(
          (role) => DEMO_ACCOUNTS[role].username === username
        );
        if (demoRole && !DEMO_LOGIN_ENABLED) {
          return null;
        }

        let candidates: AuthCandidate[];
        switch (credentials.userType as UserType | undefined) {
          case "Admin": {
            const user = await prisma.admin.findUnique({ where: { username } });
            candidates = user ? [{ user, role: "admin" }] : [];
            break;
          }
          case "Student": {
            const user = await prisma.student.findUnique({ where: { username } });
            candidates = user ? [{ user, role: "student" }] : [];
            break;
          }
          case "Teacher": {
            const user = await prisma.teacher.findUnique({ where: { username } });
            candidates = user ? [{ user, role: "teacher" }] : [];
            break;
          }
          case "Parent": {
            const user = await prisma.parent.findUnique({ where: { username } });
            candidates = user ? [{ user, role: "parent" }] : [];
            break;
          }
          case undefined: {
            const [admin, student, teacher, parent] = await Promise.all([
              prisma.admin.findUnique({ where: { username } }),
              prisma.student.findUnique({ where: { username } }),
              prisma.teacher.findUnique({ where: { username } }),
              prisma.parent.findUnique({ where: { username } }),
            ]);
            candidates = [
              ...(admin ? [{ user: admin, role: "admin" as const }] : []),
              ...(student ? [{ user: student, role: "student" as const }] : []),
              ...(teacher ? [{ user: teacher, role: "teacher" as const }] : []),
              ...(parent ? [{ user: parent, role: "parent" as const }] : []),
            ];
            break;
          }
          default:
            return null;
        }

        const matchingCandidates = (
          await Promise.all(
            candidates.map(async ({ user, role }) => {
              const isDemo =
                DEMO_LOGIN_ENABLED &&
                demoRole === role &&
                password === DEMO_ACCOUNTS[role].password;
              const passwordMatches =
                isDemo || (await verifyPassword(password, user.password));
              return passwordMatches ? { user, role } : null;
            })
          )
        ).filter(
          (candidate): candidate is NonNullable<typeof candidate> =>
            candidate !== null
        );

        if (matchingCandidates.length !== 1) {
          throw new Error("Invalid username or password.");
        }

        const { user, role } = matchingCandidates[0];

        // 🔹 Ensure user is approved
        if (user.approved !== "ACCEPTED") {
          throw new Error("Your account is not approved yet.");
        }

        return {
          id: user.id,
          name: user.name,
          username: user.username,
          email: user.email,
          phone: user.phone,
          role,
        };
      },
    }),
  ],
  callbacks: {
    async jwt({ token, user }) {
      if (user) {
        token.id = user.id;
        token.role = user.role; // Make sure `role` is returned properly
      }
      return token;
    },
    async session({ session, token }) {
      if (session.user) {
        session.user.id = token.id as string;
        session.user.role = token.role as string;
      }
      return session;
    },
  },
  pages: {
    signIn: "/",
  },
  secret: authSecret,
};
