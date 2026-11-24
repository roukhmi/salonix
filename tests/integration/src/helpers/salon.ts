import type { Database } from "@salonix/types";
import {
  createConfirmedUser,
  createSalon,
  uniqueSuffix,
  type Client,
  type SalonRow,
  type TestUser,
} from "./supabase";

type Tables = Database["public"]["Tables"];
type Enums = Database["public"]["Enums"];
export type BookingMode = Enums["booking_mode"];
export type MemberRole = Enums["salon_member_role"];
export type PriceType = Enums["price_type"];
export type StaffRow = Tables["staff"]["Row"];
export type ServiceRow = Tables["services"]["Row"];

/** The salon columns owners/managers may set for booking (rls-matrix footnote ¹). */
export type BookingSettings = Partial<
  Pick<
    SalonRow,
    | "booking_mode"
    | "pending_expiry_minutes"
    | "min_lead_time_minutes"
    | "max_advance_days"
    | "cancellation_cutoff_minutes"
    | "slot_interval_minutes"
  >
>;

export interface StaffSpec {
  name?: string;
  /** Give the staff member a login: a real user, `salon_members` role `staff`, `staff.user_id`. */
  account?: boolean;
  sortOrder?: number;
}

export interface ServiceSpec {
  name?: string;
  durationMinutes?: number;
  bufferMinutes?: number;
  priceType?: PriceType;
  priceMinor?: number | null;
  bookingModeOverride?: BookingMode | null;
}

export interface HoursSpec {
  weekday: number;
  opensAt: string;
  closesAt: string;
}

export interface StaffMember {
  id: string;
  row: StaffRow;
  /** Present when the staff member has a login. */
  user?: TestUser;
}

export interface SalonFixture {
  salon: SalonRow;
  owner: TestUser;
  managers: TestUser[];
  staff: StaffMember[];
  services: ServiceRow[];
}

export interface SalonOptions {
  label?: string;
  name?: string;
  /** Default 1 staff member without a login. */
  staff?: StaffSpec[];
  /** Default one 30-minute service at 100.00 MAD. */
  services?: ServiceSpec[];
  /** `[staffIndex, serviceIndex]` links. Default: every staff member performs every service. */
  assignments?: [number, number][];
  /** Default: every day (ISO 1–7) 09:00–19:00, so any future date has hours. */
  hours?: HoursSpec[];
  managers?: number;
  settings?: BookingSettings;
  /** Default true (`publish_salon` as the owner). */
  publish?: boolean;
}

export const EVERY_DAY_9_TO_19: HoursSpec[] = [1, 2, 3, 4, 5, 6, 7].map((weekday) => ({
  weekday,
  opensAt: "09:00",
  closesAt: "19:00",
}));

/** Open around the clock (00:00–23:59, overnight opening is not supported in v1). */
export const ALL_DAY_HOURS: HoursSpec[] = [1, 2, 3, 4, 5, 6, 7].map((weekday) => ({
  weekday,
  opensAt: "00:00",
  closesAt: "23:59",
}));

function fail(step: string, error: { message: string; code?: string } | null): never {
  throw new Error(`fixture ${step} failed: ${error?.code ?? ""} ${error?.message ?? "no data"}`);
}

/** Adds a member row as the salon owner (RLS: only the owner inserts non-owner members). */
export async function addMember(
  ownerClient: Client,
  salonId: string,
  invitee: TestUser,
  role: Exclude<MemberRole, "owner">,
): Promise<void> {
  const { data, error } = await ownerClient.rpc("invite_salon_member", {
    p_salon_id: salonId,
    p_email: invitee.email,
    p_role: role,
  });
  if (error || !data?.[0]) fail(`invite_salon_member(${role})`, error);
  const acceptance = await invitee.client.rpc("accept_salon_invitation", {
    p_invitation_id: data[0].invitation_id,
  });
  if (acceptance.error) fail(`accept_salon_invitation(${role})`, acceptance.error);
}

export async function addStaff(
  client: Client,
  salonId: string,
  spec: { name: string; userId?: string; sortOrder?: number },
): Promise<StaffRow> {
  const { data, error } = await client
    .from("staff")
    .insert({
      salon_id: salonId,
      display_name: spec.name,
      user_id: spec.userId ?? null,
      sort_order: spec.sortOrder ?? 0,
    })
    .select()
    .single();
  if (error || !data) fail("staff", error);
  return data;
}

export async function addService(
  client: Client,
  salonId: string,
  spec: ServiceSpec & { name: string },
): Promise<ServiceRow> {
  const priceType = spec.priceType ?? "fixed";
  const { data, error } = await client
    .from("services")
    .insert({
      salon_id: salonId,
      name: spec.name,
      price_type: priceType,
      price_minor: priceType === "on_request" ? null : (spec.priceMinor ?? 10_000),
      duration_minutes: spec.durationMinutes ?? 30,
      buffer_minutes: spec.bufferMinutes ?? 0,
      booking_mode_override: spec.bookingModeOverride ?? null,
    })
    .select()
    .single();
  if (error || !data) fail("services", error);
  return data;
}

export async function assign(
  client: Client,
  salonId: string,
  staffId: string,
  serviceId: string,
): Promise<void> {
  const { error } = await client
    .from("staff_services")
    .insert({ salon_id: salonId, staff_id: staffId, service_id: serviceId });
  if (error) fail("staff_services", error);
}

export async function addHours(client: Client, salonId: string, hours: HoursSpec[]): Promise<void> {
  if (hours.length === 0) return;
  const { error } = await client.from("salon_hours").insert(
    hours.map((h) => ({
      salon_id: salonId,
      weekday: h.weekday,
      opens_at: h.opensAt,
      closes_at: h.closesAt,
    })),
  );
  if (error) fail("salon_hours", error);
}

export async function updateSettings(
  client: Client,
  salonId: string,
  settings: BookingSettings,
): Promise<SalonRow> {
  const { data, error } = await client
    .from("salons")
    .update(settings)
    .eq("id", salonId)
    .select()
    .single();
  if (error || !data) fail("salon settings", error);
  return data;
}

export async function publish(client: Client, salonId: string): Promise<SalonRow> {
  const { data, error } = await client.rpc("publish_salon", { p_salon_id: salonId });
  if (error || !data) fail("publish_salon", error);
  return data;
}

/** A confirmed customer with a real password session and a recognisable full name. */
export function createCustomer(label = "customer", fullName = "Client Test"): Promise<TestUser> {
  return createConfirmedUser({ label, fullName, accountType: "customer" });
}

/**
 * Builds a salon the way an owner does it through their own session (RLS applies): create_salon,
 * members, staff, services, staff_services, salon_hours, booking settings, then publish_salon.
 */
export async function setupSalon(options: SalonOptions = {}): Promise<SalonFixture> {
  const label = options.label ?? "salon";
  const owner = await createConfirmedUser({
    label: `${label}-owner`,
    fullName: "Owner Test",
    accountType: "business",
  });
  const created = await createSalon(owner.client, {
    name: options.name ?? `Salon ${label} ${uniqueSuffix()}`,
  });

  const managers: TestUser[] = [];
  for (let n = 0; n < (options.managers ?? 0); n += 1) {
    const manager = await createConfirmedUser({
      label: `${label}-manager`,
      fullName: `Manager ${n + 1}`,
      accountType: "business",
    });
    await addMember(owner.client, created.id, manager, "manager");
    managers.push(manager);
  }

  const staff: StaffMember[] = [];
  const staffSpecs = options.staff ?? [{}];
  for (const [index, spec] of staffSpecs.entries()) {
    const name = spec.name ?? `Staff ${index + 1}`;
    let user: TestUser | undefined;
    if (spec.account) {
      user = await createConfirmedUser({ label: `${label}-staff`, fullName: name });
      await addMember(owner.client, created.id, user, "staff");
    }
    const row = await addStaff(owner.client, created.id, {
      name,
      userId: user?.id,
      sortOrder: spec.sortOrder ?? index,
    });
    staff.push({ id: row.id, row, user });
  }

  const services: ServiceRow[] = [];
  const serviceSpecs = options.services ?? [{}];
  for (const [index, spec] of serviceSpecs.entries()) {
    services.push(
      await addService(owner.client, created.id, {
        ...spec,
        name: spec.name ?? `Service ${index + 1}`,
      }),
    );
  }

  const links =
    options.assignments ??
    staff.flatMap((_, staffIndex) =>
      services.map((__, serviceIndex): [number, number] => [staffIndex, serviceIndex]),
    );
  for (const [staffIndex, serviceIndex] of links) {
    const member = staff[staffIndex];
    const service = services[serviceIndex];
    if (!member || !service) throw new Error(`bad assignment [${staffIndex}, ${serviceIndex}]`);
    await assign(owner.client, created.id, member.id, service.id);
  }

  await addHours(owner.client, created.id, options.hours ?? EVERY_DAY_9_TO_19);

  let salon = created;
  if (options.settings && Object.keys(options.settings).length > 0) {
    salon = await updateSettings(owner.client, created.id, options.settings);
  }
  if (options.publish ?? true) {
    salon = await publish(owner.client, created.id);
  }
  return { salon, owner, managers, staff, services };
}

/** The login of a staff member created with `account: true`. */
export function loginOf(member: StaffMember): TestUser {
  if (!member.user) throw new Error(`staff ${member.id} has no login`);
  return member.user;
}

/** The `index`-th element or a thrown error (keeps `noUncheckedIndexedAccess` honest). */
export function nth<T>(items: readonly T[], index: number): T {
  const item = items[index];
  if (item === undefined) throw new Error(`no element at index ${index}`);
  return item;
}
