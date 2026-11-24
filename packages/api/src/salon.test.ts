import { describe, expect, it } from "vitest";
import {
  acceptSalonInvitation,
  createSalonInvitationUrl,
  getSalonCalendar,
  getSalonClients,
  getSalonStats,
  grantPortfolioConsent,
  inviteSalonMember,
  revokePortfolioConsent,
  revokeSalonInvitation,
  type SalonApiClient,
} from "./salon";

interface Call {
  fn: string;
  args: Record<string, unknown>;
}

function fakeClient(result: { data: unknown; error: unknown }) {
  const calls: Call[] = [];
  const client = {
    rpc(fn: string, args: Record<string, unknown>) {
      calls.push({ fn, args });
      return Promise.resolve(result);
    },
  } as unknown as SalonApiClient;
  return { client, calls };
}

const SALON = "6f1d2c3b-4a59-4687-9a0b-1c2d3e4f5a6b";

describe("U-API-02 Phase 4 RPC wrappers", () => {
  it("uses explicit invitation and consent RPCs", async () => {
    const { client, calls } = fakeClient({
      data: [
        {
          invitation_id: "invite-1",
          invited_email: "staff@example.test",
          role: "staff",
          expires_at: "2027-01-01T00:00:00Z",
        },
      ],
      error: null,
    });
    expect(
      await inviteSalonMember(client, {
        salonId: SALON,
        email: "staff@example.test",
        role: "staff",
      }),
    ).toMatchObject({ ok: true, data: { invitation_id: "invite-1" } });
    expect(calls[0]).toEqual({
      fn: "invite_salon_member",
      args: { p_salon_id: SALON, p_email: "staff@example.test", p_role: "staff" },
    });

    await acceptSalonInvitation(client, "invite-1");
    await revokeSalonInvitation(client, "invite-1");
    await grantPortfolioConsent(client, "media-1");
    await revokePortfolioConsent(client, "consent-1");
    await getSalonClients(client, { salonId: SALON, query: "Samira", limit: 20 });
    await getSalonStats(client, { salonId: SALON, from: "2027-01-01", to: "2027-01-31" });
    expect(calls.slice(1).map(({ fn }) => fn)).toEqual([
      "accept_salon_invitation",
      "revoke_salon_invitation",
      "grant_portfolio_consent",
      "revoke_portfolio_consent",
      "get_salon_clients",
      "get_salon_stats",
    ]);
    expect(calls[5]?.args).toEqual({
      p_salon_id: SALON,
      p_query: "Samira",
      p_limit: 20,
    });
    expect(calls[6]?.args).toEqual({
      p_salon_id: SALON,
      p_from: "2027-01-01",
      p_to: "2027-01-31",
    });
    expect(
      createSalonInvitationUrl(
        "https://salonix.example/",
        "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
        "ar",
      ),
    ).toBe(
      "https://salonix.example/ar/invitations/accept?invitation_id=aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
    );
    expect(() => createSalonInvitationUrl("https://salonix.example", "not-a-token", "fr")).toThrow(
      "Invalid invitation id",
    );
  });

  it("maps calendar filters and omits optional bounds", async () => {
    const { client, calls } = fakeClient({ data: [], error: null });
    const result = await getSalonCalendar(client, {
      salonId: SALON,
      from: "2027-01-01T00:00:00Z",
      to: "2027-01-08T00:00:00Z",
    });
    expect(result).toEqual({ ok: true, data: [] });
    expect(calls[0]).toEqual({
      fn: "get_salon_calendar",
      args: {
        p_salon_id: SALON,
        p_from: "2027-01-01T00:00:00Z",
        p_to: "2027-01-08T00:00:00Z",
      },
    });
  });
});
