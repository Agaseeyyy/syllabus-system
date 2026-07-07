export type AuthSession = {
  user: {
    id: string;
    email: string;
    name?: string | null;
    image?: string | null;
    role?: string | null;
  };
  expiresAt?: string | Date;
};
