import React, { useEffect, useState } from "react";
import { t, isRTL } from "../i18n";
import { mobileApi, type AvailableSlot } from "../services/api";

export interface BookingWizardScreenProps {
  salonId: string;
  preselectedServiceId?: string;
  onSuccess: (bookingId: string) => void;
  onCancel: () => void;
}

interface ServiceItem {
  id: string;
  name: string;
  price_minor: number | null;
  duration_minutes: number;
}

interface StaffItem {
  id: string;
  display_name: string;
}

export function BookingWizardScreen({
  salonId,
  preselectedServiceId,
  onSuccess,
  onCancel,
}: BookingWizardScreenProps) {
  const [services, setServices] = useState<ServiceItem[]>([]);
  const [staff, setStaff] = useState<StaffItem[]>([]);
  const [selectedServices, setSelectedServices] = useState<string[]>(
    preselectedServiceId ? [preselectedServiceId] : [],
  );
  const [selectedStaff, setSelectedStaff] = useState<string | undefined>();
  const [availableDates, setAvailableDates] = useState<string[]>([]);
  const [selectedDate, setSelectedDate] = useState<string | undefined>();
  const [slots, setSlots] = useState<AvailableSlot[]>([]);
  const [selectedSlot, setSelectedSlot] = useState<AvailableSlot | undefined>();
  const [note, setNote] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const rtl = isRTL();

  // Load salon details for services & staff
  useEffect(() => {
    mobileApi
      .getSalonPage(salonId)
      .then((data) => {
        const payload = data as { services?: ServiceItem[]; staff?: StaffItem[] } | null;
        if (payload?.services) setServices(payload.services);
        if (payload?.staff) setStaff(payload.staff);
      })
      .catch(() => {});
  }, [salonId]);

  // Load available dates when services are selected
  useEffect(() => {
    if (!selectedServices.length) return;
    const today = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Africa/Casablanca",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date());

    mobileApi
      .getAvailableDates({
        salonId,
        serviceIds: selectedServices,
        fromDate: today,
        days: 14,
        staffId: selectedStaff,
      })
      .then((dates) => {
        setAvailableDates(dates);
        if (dates.length && (!selectedDate || !dates.includes(selectedDate))) {
          setSelectedDate(dates[0]);
        }
      })
      .catch(() => {});
  }, [salonId, selectedServices, selectedStaff]);

  // Load slots when date is selected
  useEffect(() => {
    if (!selectedDate || !selectedServices.length) return;
    mobileApi
      .getAvailableSlots({
        salonId,
        serviceIds: selectedServices,
        localDate: selectedDate,
        staffId: selectedStaff,
      })
      .then((res) => {
        setSlots(res);
        setSelectedSlot(undefined);
      })
      .catch(() => {});
  }, [salonId, selectedServices, selectedDate, selectedStaff]);

  const toggleService = (id: string) => {
    if (selectedServices.includes(id)) {
      if (selectedServices.length > 1) {
        setSelectedServices(selectedServices.filter((s) => s !== id));
      }
    } else {
      setSelectedServices([...selectedServices, id]);
    }
  };

  const handleConfirm = async () => {
    if (!selectedSlot) return;
    setIsSubmitting(true);
    setError(null);
    try {
      const res = await mobileApi.createBooking({
        salonId,
        serviceIds: selectedServices,
        startAt: selectedSlot.start_at,
        staffId: selectedStaff || selectedSlot.staff_id,
        customerNote: note || undefined,
        idempotencyKey: `mob-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`,
      });
      const created = res as { id?: string } | null;
      if (created?.id) {
        onSuccess(created.id);
      } else {
        onSuccess("ok");
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : t("booking.errors.failed"));
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      data-testid="booking-wizard-screen"
      style={{
        padding: 16,
        maxWidth: 600,
        margin: "0 auto",
        direction: rtl ? "rtl" : "ltr",
        fontFamily: "system-ui, -apple-system, sans-serif",
      }}
    >
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          marginBottom: 20,
        }}
      >
        <h1 style={{ margin: 0, fontSize: 20, fontWeight: 700, color: "#221319" }}>
          {t("booking.title")}
        </h1>
        <button
          type="button"
          onClick={onCancel}
          style={{ border: "none", background: "none", fontSize: 16 }}
        >
          ✕
        </button>
      </div>

      {error ? (
        <div
          style={{
            padding: 10,
            borderRadius: 8,
            backgroundColor: "#fee2e2",
            color: "#991b1b",
            marginBottom: 16,
          }}
        >
          {error}
        </div>
      ) : null}

      {/* 1. Services */}
      <section style={{ marginBottom: 20 }}>
        <h3 style={{ fontSize: 16, fontWeight: 600, marginBottom: 8 }}>
          {t("booking.selectService")}
        </h3>
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          {services.map((srv) => {
            const isChecked = selectedServices.includes(srv.id);
            return (
              <div
                key={srv.id}
                data-testid={`wizard-service-${srv.id}`}
                onClick={() => toggleService(srv.id)}
                style={{
                  padding: 12,
                  borderRadius: 10,
                  border: isChecked ? "2px solid #7a1a4c" : "1px solid #dcd1d7",
                  backgroundColor: isChecked ? "#fbf2f6" : "#ffffff",
                  cursor: "pointer",
                  display: "flex",
                  justifyContent: "space-between",
                }}
              >
                <div>
                  <span style={{ fontWeight: 600 }}>{srv.name}</span>
                  <span style={{ fontSize: 13, color: "#6b5c65", marginInlineStart: 8 }}>
                    ({srv.duration_minutes} min)
                  </span>
                </div>
                {srv.price_minor ? (
                  <span style={{ fontWeight: 600, color: "#7a1a4c" }}>
                    {(srv.price_minor / 100).toFixed(0)} MAD
                  </span>
                ) : null}
              </div>
            );
          })}
        </div>
      </section>

      {/* 2. Staff */}
      {staff.length ? (
        <section style={{ marginBottom: 20 }}>
          <h3 style={{ fontSize: 16, fontWeight: 600, marginBottom: 8 }}>
            {t("booking.selectStaff")}
          </h3>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <button
              type="button"
              data-testid="staff-any-btn"
              onClick={() => setSelectedStaff(undefined)}
              style={{
                padding: "8px 12px",
                borderRadius: 8,
                border: !selectedStaff ? "2px solid #7a1a4c" : "1px solid #dcd1d7",
                backgroundColor: !selectedStaff ? "#fbf2f6" : "#ffffff",
                cursor: "pointer",
              }}
            >
              {t("booking.anyStaff")}
            </button>
            {staff.map((stf) => {
              const isSelected = selectedStaff === stf.id;
              return (
                <button
                  key={stf.id}
                  type="button"
                  data-testid={`staff-btn-${stf.id}`}
                  onClick={() => setSelectedStaff(stf.id)}
                  style={{
                    padding: "8px 12px",
                    borderRadius: 8,
                    border: isSelected ? "2px solid #7a1a4c" : "1px solid #dcd1d7",
                    backgroundColor: isSelected ? "#fbf2f6" : "#ffffff",
                    cursor: "pointer",
                  }}
                >
                  {stf.display_name}
                </button>
              );
            })}
          </div>
        </section>
      ) : null}

      {/* 3. Dates */}
      {availableDates.length ? (
        <section style={{ marginBottom: 20 }}>
          <h3 style={{ fontSize: 16, fontWeight: 600, marginBottom: 8 }}>
            {t("booking.selectDate")}
          </h3>
          <div style={{ display: "flex", gap: 8, overflowX: "auto", paddingBottom: 6 }}>
            {availableDates.map((dt) => {
              const isSelected = selectedDate === dt;
              return (
                <button
                  key={dt}
                  type="button"
                  data-testid={`date-btn-${dt}`}
                  onClick={() => setSelectedDate(dt)}
                  style={{
                    padding: "8px 12px",
                    borderRadius: 10,
                    border: isSelected ? "2px solid #7a1a4c" : "1px solid #dcd1d7",
                    backgroundColor: isSelected ? "#7a1a4c" : "#ffffff",
                    color: isSelected ? "#ffffff" : "#221319",
                    cursor: "pointer",
                    whiteSpace: "nowrap",
                  }}
                >
                  {dt}
                </button>
              );
            })}
          </div>
        </section>
      ) : null}

      {/* 4. Time slots */}
      {selectedDate && slots.length ? (
        <section style={{ marginBottom: 20 }}>
          <h3 style={{ fontSize: 16, fontWeight: 600, marginBottom: 8 }}>
            {t("booking.selectTime")}
          </h3>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 8 }}>
            {slots.map((slot) => {
              const timeFormatted = new Date(slot.start_at).toLocaleTimeString([], {
                hour: "2-digit",
                minute: "2-digit",
                timeZone: "Africa/Casablanca",
              });
              const isSelected = selectedSlot?.start_at === slot.start_at;
              return (
                <button
                  key={slot.start_at}
                  type="button"
                  data-testid={`slot-btn-${slot.start_at}`}
                  onClick={() => setSelectedSlot(slot)}
                  style={{
                    padding: "10px 8px",
                    borderRadius: 8,
                    border: isSelected ? "2px solid #7a1a4c" : "1px solid #dcd1d7",
                    backgroundColor: isSelected ? "#fbf2f6" : "#ffffff",
                    color: isSelected ? "#7a1a4c" : "#221319",
                    fontWeight: 600,
                    cursor: "pointer",
                  }}
                >
                  {timeFormatted}
                </button>
              );
            })}
          </div>
        </section>
      ) : selectedDate && !slots.length ? (
        <p style={{ color: "#8a7b83" }}>{t("booking.errors.slotUnavailable")}</p>
      ) : null}

      {/* 5. Notes */}
      <section style={{ marginBottom: 24 }}>
        <h3 style={{ fontSize: 16, fontWeight: 600, marginBottom: 8 }}>{t("booking.notes")}</h3>
        <textarea
          data-testid="booking-notes-input"
          value={note}
          onChange={(e) => setNote(e.target.value)}
          rows={3}
          style={{
            width: "100%",
            boxSizing: "border-box",
            borderRadius: 8,
            border: "1px solid #dcd1d7",
            padding: 10,
            fontSize: 14,
            direction: rtl ? "rtl" : "ltr",
          }}
        />
      </section>

      <button
        type="button"
        data-testid="confirm-booking-btn"
        disabled={!selectedSlot || isSubmitting}
        onClick={handleConfirm}
        style={{
          width: "100%",
          padding: 14,
          borderRadius: 12,
          backgroundColor: selectedSlot && !isSubmitting ? "#7a1a4c" : "#dcd1d7",
          color: "#ffffff",
          fontWeight: 600,
          fontSize: 16,
          border: "none",
          cursor: selectedSlot && !isSubmitting ? "pointer" : "not-allowed",
        }}
      >
        {isSubmitting ? t("booking.confirming") : t("booking.confirm")}
      </button>
    </div>
  );
}
