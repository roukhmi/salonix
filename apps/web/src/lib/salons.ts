import "server-only";
import { createClient } from "@/lib/supabase/server";

export const SALON_STATUSES = ["draft", "published", "suspended"] as const;
export type SalonStatus = (typeof SALON_STATUSES)[number];
export const SALON_ROLES = ["owner", "manager", "staff"] as const;
export type SalonRole = (typeof SALON_ROLES)[number];

export interface MySalon {
  id: string;
  name: string;
  status: SalonStatus;
  role: SalonRole;
  createdAt: string | null;
}

interface MembershipRow {
  role: string;
  salon: {
    id: string;
    name: string;
    status: string;
    created_at: string | null;
  } | null;
}

function isStatus(value: string): value is SalonStatus {
  return (SALON_STATUSES as readonly string[]).includes(value);
}

function isRole(value: string): value is SalonRole {
  return (SALON_ROLES as readonly string[]).includes(value);
}

/**
 * The salons `userId` belongs to, newest first (RLS: own memberships, salons of members).
 * Returns null when the query fails.
 */
export async function getMySalons(userId: string): Promise<MySalon[] | null> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("salon_members")
    .select("role, salon:salons(id, name, status, created_at)")
    .eq("user_id", userId);
  if (error) {
    console.error("[dashboard] salons query failed", error.message);
    return null;
  }
  return ((data ?? []) as unknown as MembershipRow[])
    .flatMap((row): MySalon[] => {
      const salon = row.salon;
      if (!salon || !isStatus(salon.status) || !isRole(row.role)) return [];
      return [
        {
          id: salon.id,
          name: salon.name,
          status: salon.status,
          role: row.role,
          createdAt: salon.created_at,
        },
      ];
    })
    .sort((a, b) => (b.createdAt ?? "").localeCompare(a.createdAt ?? ""));
}
