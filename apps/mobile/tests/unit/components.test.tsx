import { describe, it, expect, vi } from "vitest";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { SalonCard } from "../../src/components/SalonCard";
import { BookingCard } from "../../src/components/BookingCard";
import { LanguagePicker } from "../../src/components/LanguagePicker";
import type { SalonSearchResult, MyBooking } from "../../src/services/api";

describe("Mobile Components", () => {
  it("renders SalonCard correctly with rating and price", () => {
    const mockSalon: SalonSearchResult = {
      id: "salon-1",
      slug: "salon-marrakech",
      name: "Salon Marrakech",
      cover_path: "https://example.com/cover.jpg",
      logo_path: "",
      rating_avg: 4.9,
      rating_count: 24,
      min_price_minor: 15000,
      city_name_ar: "مراكش",
      city_name_fr: "Marrakech",
      city_name_en: "Marrakech",
      neighborhood_name_ar: "جليز",
      neighborhood_name_fr: "Guéliz",
      neighborhood_name_en: "Gueliz",
      city_id: "city-m",
      city_slug: "marrakech",
      audience: "women",
      category_slugs: ["hair-salon"],
      is_verified: true,
      total_count: 1,
    };

    const html = renderToStaticMarkup(
      <SalonCard
        salon={mockSalon}
        isFavorite={false}
        onPress={vi.fn()}
        onToggleFavorite={vi.fn()}
      />,
    );

    expect(html).toContain("Salon Marrakech");
    expect(html).toContain("4.9");
    expect(html).toContain("150 MAD");
    expect(html).toContain("Guéliz, Marrakech");
  });

  it("renders BookingCard correctly with status and cancel button", () => {
    const mockBooking: MyBooking = {
      id: "bkg-1",
      salon_id: "salon-1",
      salon_name: "Salon Marrakech",
      salon_slug: "salon-marrakech",
      salon_published: true,
      services: ["Brushing", "Coupe"],
      staff_display_name: "Fatima",
      start_at: "2026-11-26T14:00:00.000Z",
      start_local: "2026-11-26 15:00",
      end_at: "2026-11-26T15:00:00.000Z",
      status: "confirmed",
      total_price_minor: 25000,
      currency: "MAD",
      customer_note: "Sans shampoing",
      can_cancel: true,
      can_review: false,
      cancellation_reason: "",
      review_id: "",
      created_at: "2026-11-24T10:00:00.000Z",
    };

    const html = renderToStaticMarkup(
      <BookingCard booking={mockBooking} onCancel={vi.fn()} isCancelling={false} />,
    );

    expect(html).toContain("Salon Marrakech");
    expect(html).toContain("Brushing, Coupe");
    expect(html).toContain("Fatima");
    expect(html).toContain("250 MAD");
    expect(html).toContain("Confirmé");
  });

  it("renders LanguagePicker with Arabic, French, and English buttons", () => {
    const html = renderToStaticMarkup(<LanguagePicker />);
    expect(html).toContain("العربية");
    expect(html).toContain("Français");
    expect(html).toContain("English");
  });
});
