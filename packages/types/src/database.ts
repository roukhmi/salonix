
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {
  
  "public": {
          Tables: {
            "audit_logs": {
                  Row: {
                    "action": string,"actor_id": string | null,"entity_id": string | null,"entity_type": string,"id": number,"metadata": NonNullable<Json>,"occurred_at": string,"salon_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "action": string,"actor_id"?: string | null,"entity_id"?: string | null,"entity_type": string,"id"?: never,"metadata"?: NonNullable<Json>,"occurred_at"?: string,"salon_id"?: string | null
                  }
                  Update: {
                    "action"?: string,"actor_id"?: string | null,"entity_id"?: string | null,"entity_type"?: string,"id"?: never,"metadata"?: NonNullable<Json>,"occurred_at"?: string,"salon_id"?: string | null
                  }
                  Relationships: [
                    
                  ]
                },"availability_exceptions": {
                  Row: {
                    "created_at": string,"created_by": string | null,"ends_at": string,"id": string,"kind": Database["public"]['Enums']["availability_exception_kind"],"note": string | null,"salon_id": string,"staff_id": string | null,"starts_at": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by"?: string | null,"ends_at": string,"id"?: string,"kind": Database["public"]['Enums']["availability_exception_kind"],"note"?: string | null,"salon_id": string,"staff_id"?: string | null,"starts_at": string,"updated_at"?: string
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string | null,"ends_at"?: string,"id"?: string,"kind"?: Database["public"]['Enums']["availability_exception_kind"],"note"?: string | null,"salon_id"?: string,"staff_id"?: string | null,"starts_at"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "availability_exceptions_salon_id_fkey"
      columns: ["salon_id"]
isOneToOne: false
      referencedRelation: "salons"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "availability_exceptions_staff_fk"
      columns: ["salon_id","staff_id"]
isOneToOne: false
      referencedRelation: "staff"
      referencedColumns: ["salon_id","id"]
    }
                  ]
                },"booking_events": {
                  Row: {
                    "actor_id": string | null,"actor_kind": Database["public"]['Enums']["booking_actor"],"booking_id": string,"created_at": string,"from_status": Database["public"]['Enums']["booking_status"] | null,"id": number,"reason": string | null,"to_status": Database["public"]['Enums']["booking_status"]
                  }
                  ComputedFields: never
                  Insert: {
                    "actor_id"?: string | null,"actor_kind": Database["public"]['Enums']["booking_actor"],"booking_id": string,"created_at"?: string,"from_status"?: Database["public"]['Enums']["booking_status"] | null,"id"?: never,"reason"?: string | null,"to_status": Database["public"]['Enums']["booking_status"]
                  }
                  Update: {
                    "actor_id"?: string | null,"actor_kind"?: Database["public"]['Enums']["booking_actor"],"booking_id"?: string,"created_at"?: string,"from_status"?: Database["public"]['Enums']["booking_status"] | null,"id"?: never,"reason"?: string | null,"to_status"?: Database["public"]['Enums']["booking_status"]
                  }
                  Relationships: [
                    {
      foreignKeyName: "booking_events_booking_id_fkey"
      columns: ["booking_id"]
isOneToOne: false
      referencedRelation: "bookings"
      referencedColumns: ["id"]
    }
                  ]
                },"booking_services": {
                  Row: {
                    "booking_id": string,"buffer_minutes": number,"duration_minutes": number,"position": number,"price_minor": number | null,"price_type": Database["public"]['Enums']["price_type"],"service_id": string | null,"service_name": string
                  }
                  ComputedFields: never
                  Insert: {
                    "booking_id": string,"buffer_minutes"?: number,"duration_minutes": number,"position": number,"price_minor"?: number | null,"price_type": Database["public"]['Enums']["price_type"],"service_id"?: string | null,"service_name": string
                  }
                  Update: {
                    "booking_id"?: string,"buffer_minutes"?: number,"duration_minutes"?: number,"position"?: number,"price_minor"?: number | null,"price_type"?: Database["public"]['Enums']["price_type"],"service_id"?: string | null,"service_name"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "booking_services_booking_id_fkey"
      columns: ["booking_id"]
isOneToOne: false
      referencedRelation: "bookings"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "booking_services_service_id_fkey"
      columns: ["service_id"]
isOneToOne: false
      referencedRelation: "services"
      referencedColumns: ["id"]
    }
                  ]
                },"booking_status_transitions": {
                  Row: {
                    "actor_kind": Database["public"]['Enums']["booking_actor"],"from_status": Database["public"]['Enums']["booking_status"],"to_status": Database["public"]['Enums']["booking_status"]
                  }
                  ComputedFields: never
                  Insert: {
                    "actor_kind": Database["public"]['Enums']["booking_actor"],"from_status": Database["public"]['Enums']["booking_status"],"to_status": Database["public"]['Enums']["booking_status"]
                  }
                  Update: {
                    "actor_kind"?: Database["public"]['Enums']["booking_actor"],"from_status"?: Database["public"]['Enums']["booking_status"],"to_status"?: Database["public"]['Enums']["booking_status"]
                  }
                  Relationships: [
                    
                  ]
                },"bookings": {
                  Row: {
                    "blocked_until": string,"booking_mode": Database["public"]['Enums']["booking_mode"],"cancellation_reason": string | null,"client_profile_id": string,"created_at": string,"created_by": string | null,"currency": string,"customer_id": string | null,"customer_note": string | null,"end_at": string,"expires_at": string | null,"id": string,"idempotency_key": string | null,"request_hash": string | null,"salon_id": string,"source": Database["public"]['Enums']["booking_source"],"staff_id": string,"start_at": string,"status": Database["public"]['Enums']["booking_status"],"status_changed_at": string,"total_duration_minutes": number,"total_price_minor": number | null,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "blocked_until": string,"booking_mode": Database["public"]['Enums']["booking_mode"],"cancellation_reason"?: string | null,"client_profile_id": string,"created_at"?: string,"created_by"?: string | null,"currency"?: string,"customer_id"?: string | null,"customer_note"?: string | null,"end_at": string,"expires_at"?: string | null,"id"?: string,"idempotency_key"?: string | null,"request_hash"?: string | null,"salon_id": string,"source": Database["public"]['Enums']["booking_source"],"staff_id": string,"start_at": string,"status": Database["public"]['Enums']["booking_status"],"status_changed_at"?: string,"total_duration_minutes": number,"total_price_minor"?: number | null,"updated_at"?: string
                  }
                  Update: {
                    "blocked_until"?: string,"booking_mode"?: Database["public"]['Enums']["booking_mode"],"cancellation_reason"?: string | null,"client_profile_id"?: string,"created_at"?: string,"created_by"?: string | null,"currency"?: string,"customer_id"?: string | null,"customer_note"?: string | null,"end_at"?: string,"expires_at"?: string | null,"id"?: string,"idempotency_key"?: string | null,"request_hash"?: string | null,"salon_id"?: string,"source"?: Database["public"]['Enums']["booking_source"],"staff_id"?: string,"start_at"?: string,"status"?: Database["public"]['Enums']["booking_status"],"status_changed_at"?: string,"total_duration_minutes"?: number,"total_price_minor"?: number | null,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "bookings_client_profile_fk"
      columns: ["salon_id","client_profile_id"]
isOneToOne: false
      referencedRelation: "client_salon_profiles"
      referencedColumns: ["salon_id","id"]
    },{
      foreignKeyName: "bookings_salon_id_fkey"
      columns: ["salon_id"]
isOneToOne: false
      referencedRelation: "salons"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "bookings_staff_fk"
      columns: ["salon_id","staff_id"]
isOneToOne: false
      referencedRelation: "staff"
      referencedColumns: ["salon_id","id"]
    }
                  ]
                },"cities": {
                  Row: {
                    "created_at": string,"id": string,"is_active": boolean,"is_featured": boolean,"latitude": number | null,"longitude": number | null,"name_ar": string,"name_en": string,"name_fr": string,"region_id": string,"slug": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id"?: string,"is_active"?: boolean,"is_featured"?: boolean,"latitude"?: number | null,"longitude"?: number | null,"name_ar": string,"name_en": string,"name_fr": string,"region_id": string,"slug": string,"updated_at"?: string
                  }
                  Update: {
                    "created_at"?: string,"id"?: string,"is_active"?: boolean,"is_featured"?: boolean,"latitude"?: number | null,"longitude"?: number | null,"name_ar"?: string,"name_en"?: string,"name_fr"?: string,"region_id"?: string,"slug"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "cities_region_id_fkey"
      columns: ["region_id"]
isOneToOne: false
      referencedRelation: "regions"
      referencedColumns: ["id"]
    }
                  ]
                },"client_salon_profiles": {
                  Row: {
                    "created_at": string,"customer_id": string | null,"display_name": string | null,"email": string | null,"first_visit_at": string | null,"id": string,"last_visit_at": string | null,"notes": string | null,"phone": string | null,"preferences": NonNullable<Json>,"salon_id": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"customer_id"?: string | null,"display_name"?: string | null,"email"?: string | null,"first_visit_at"?: string | null,"id"?: string,"last_visit_at"?: string | null,"notes"?: string | null,"phone"?: string | null,"preferences"?: NonNullable<Json>,"salon_id": string,"updated_at"?: string
                  }
                  Update: {
                    "created_at"?: string,"customer_id"?: string | null,"display_name"?: string | null,"email"?: string | null,"first_visit_at"?: string | null,"id"?: string,"last_visit_at"?: string | null,"notes"?: string | null,"phone"?: string | null,"preferences"?: NonNullable<Json>,"salon_id"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "client_salon_profiles_salon_id_fkey"
      columns: ["salon_id"]
isOneToOne: false
      referencedRelation: "salons"
      referencedColumns: ["id"]
    }
                  ]
                },"client_service_history": {
                  Row: {
                    "booking_id": string | null,"client_profile_id": string,"created_at": string,"created_by": string | null,"id": string,"notes": string | null,"salon_id": string,"shared_with_client": boolean,"staff_id": string | null,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "booking_id"?: string | null,"client_profile_id": string,"created_at"?: string,"created_by"?: string | null,"id"?: string,"notes"?: string | null,"salon_id": string,"shared_with_client"?: boolean,"staff_id"?: string | null,"updated_at"?: string
                  }
                  Update: {
                    "booking_id"?: string | null,"client_profile_id"?: string,"created_at"?: string,"created_by"?: string | null,"id"?: string,"notes"?: string | null,"salon_id"?: string,"shared_with_client"?: boolean,"staff_id"?: string | null,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "client_service_history_booking_fk"
      columns: ["salon_id","booking_id"]
isOneToOne: false
      referencedRelation: "bookings"
      referencedColumns: ["salon_id","id"]
    },{
      foreignKeyName: "client_service_history_client_profile_fk"
      columns: ["salon_id","client_profile_id"]
isOneToOne: false
      referencedRelation: "client_salon_profiles"
      referencedColumns: ["salon_id","id"]
    },{
      foreignKeyName: "client_service_history_salon_id_fkey"
      columns: ["salon_id"]
isOneToOne: false
      referencedRelation: "salons"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "client_service_history_staff_fk"
      columns: ["salon_id","staff_id"]
isOneToOne: false
      referencedRelation: "staff"
      referencedColumns: ["salon_id","id"]
    }
                  ]
                },"content_reports": {
                  Row: {
                    "created_at": string,"details": string | null,"id": string,"reason": string,"reporter_id": string | null,"resolution_note": string | null,"resolved_at": string | null,"resolved_by": string | null,"status": Database["public"]['Enums']["report_status"],"target_id": string,"target_type": Database["public"]['Enums']["report_target"],"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"details"?: string | null,"id"?: string,"reason": string,"reporter_id"?: string | null,"resolution_note"?: string | null,"resolved_at"?: string | null,"resolved_by"?: string | null,"status"?: Database["public"]['Enums']["report_status"],"target_id": string,"target_type": Database["public"]['Enums']["report_target"],"updated_at"?: string
                  }
                  Update: {
                    "created_at"?: string,"details"?: string | null,"id"?: string,"reason"?: string,"reporter_id"?: string | null,"resolution_note"?: string | null,"resolved_at"?: string | null,"resolved_by"?: string | null,"status"?: Database["public"]['Enums']["report_status"],"target_id"?: string,"target_type"?: Database["public"]['Enums']["report_target"],"updated_at"?: string
                  }
                  Relationships: [
                    
                  ]
                },"favorites": {
                  Row: {
                    "created_at": string,"salon_id": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"salon_id": string,"user_id"?: string
                  }
                  Update: {
                    "created_at"?: string,"salon_id"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "favorites_salon_id_fkey"
      columns: ["salon_id"]
isOneToOne: false
      referencedRelation: "salons"
      referencedColumns: ["id"]
    }
                  ]
                },"media": {
                  Row: {
                    "booking_id": string | null,"bucket": string,"client_history_id": string | null,"created_at": string,"deleted_at": string | null,"height": number | null,"id": string,"mime_type": string,"object_path": string,"owner_id": string | null,"portfolio_consent_id": string | null,"purpose": Database["public"]['Enums']["media_purpose"],"salon_id": string | null,"size_bytes": number,"width": number | null
                  }
                  ComputedFields: never
                  Insert: {
                    "booking_id"?: string | null,"bucket": string,"client_history_id"?: string | null,"created_at"?: string,"deleted_at"?: string | null,"height"?: number | null,"id"?: string,"mime_type": string,"object_path": string,"owner_id"?: string | null,"portfolio_consent_id"?: string | null,"purpose": Database["public"]['Enums']["media_purpose"],"salon_id"?: string | null,"size_bytes": number,"width"?: number | null
                  }
                  Update: {
                    "booking_id"?: string | null,"bucket"?: string,"client_history_id"?: string | null,"created_at"?: string,"deleted_at"?: string | null,"height"?: number | null,"id"?: string,"mime_type"?: string,"object_path"?: string,"owner_id"?: string | null,"portfolio_consent_id"?: string | null,"purpose"?: Database["public"]['Enums']["media_purpose"],"salon_id"?: string | null,"size_bytes"?: number,"width"?: number | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "media_booking_id_fkey"
      columns: ["booking_id"]
isOneToOne: false
      referencedRelation: "bookings"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "media_client_history_id_fkey"
      columns: ["client_history_id"]
isOneToOne: false
      referencedRelation: "client_service_history"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "media_portfolio_consent_fk"
      columns: ["salon_id","portfolio_consent_id"]
isOneToOne: false
      referencedRelation: "portfolio_consents"
      referencedColumns: ["salon_id","id"]
    },{
      foreignKeyName: "media_salon_id_fkey"
      columns: ["salon_id"]
isOneToOne: false
      referencedRelation: "salons"
      referencedColumns: ["id"]
    }
                  ]
                },"neighborhoods": {
                  Row: {
                    "city_id": string,"created_at": string,"id": string,"is_active": boolean,"name_ar": string,"name_en": string,"name_fr": string,"slug": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "city_id": string,"created_at"?: string,"id"?: string,"is_active"?: boolean,"name_ar": string,"name_en": string,"name_fr": string,"slug": string,"updated_at"?: string
                  }
                  Update: {
                    "city_id"?: string,"created_at"?: string,"id"?: string,"is_active"?: boolean,"name_ar"?: string,"name_en"?: string,"name_fr"?: string,"slug"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "neighborhoods_city_id_fkey"
      columns: ["city_id"]
isOneToOne: false
      referencedRelation: "cities"
      referencedColumns: ["id"]
    }
                  ]
                },"notification_deliveries": {
                  Row: {
                    "attempts": number,"channel": Database["public"]['Enums']["notification_channel"],"created_at": string,"id": number,"last_error": string | null,"next_attempt_at": string | null,"notification_id": string,"provider_message_id": string | null,"status": Database["public"]['Enums']["delivery_status"],"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "attempts"?: number,"channel": Database["public"]['Enums']["notification_channel"],"created_at"?: string,"id"?: never,"last_error"?: string | null,"next_attempt_at"?: string | null,"notification_id": string,"provider_message_id"?: string | null,"status"?: Database["public"]['Enums']["delivery_status"],"updated_at"?: string
                  }
                  Update: {
                    "attempts"?: number,"channel"?: Database["public"]['Enums']["notification_channel"],"created_at"?: string,"id"?: never,"last_error"?: string | null,"next_attempt_at"?: string | null,"notification_id"?: string,"provider_message_id"?: string | null,"status"?: Database["public"]['Enums']["delivery_status"],"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "notification_deliveries_notification_id_fkey"
      columns: ["notification_id"]
isOneToOne: false
      referencedRelation: "notifications"
      referencedColumns: ["id"]
    }
                  ]
                },"notification_preferences": {
                  Row: {
                    "channel": Database["public"]['Enums']["notification_channel"],"enabled": boolean,"event_type": Database["public"]['Enums']["notification_type"],"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "channel": Database["public"]['Enums']["notification_channel"],"enabled"?: boolean,"event_type": Database["public"]['Enums']["notification_type"],"user_id"?: string
                  }
                  Update: {
                    "channel"?: Database["public"]['Enums']["notification_channel"],"enabled"?: boolean,"event_type"?: Database["public"]['Enums']["notification_type"],"user_id"?: string
                  }
                  Relationships: [
                    
                  ]
                },"notifications": {
                  Row: {
                    "booking_id": string | null,"created_at": string,"id": string,"payload": NonNullable<Json>,"read_at": string | null,"type": Database["public"]['Enums']["notification_type"],"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "booking_id"?: string | null,"created_at"?: string,"id"?: string,"payload"?: NonNullable<Json>,"read_at"?: string | null,"type": Database["public"]['Enums']["notification_type"],"user_id": string
                  }
                  Update: {
                    "booking_id"?: string | null,"created_at"?: string,"id"?: string,"payload"?: NonNullable<Json>,"read_at"?: string | null,"type"?: Database["public"]['Enums']["notification_type"],"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "notifications_booking_id_fkey"
      columns: ["booking_id"]
isOneToOne: false
      referencedRelation: "bookings"
      referencedColumns: ["id"]
    }
                  ]
                },"platform_roles": {
                  Row: {
                    "created_at": string,"granted_by": string | null,"role": Database["public"]['Enums']["platform_role"],"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"granted_by"?: string | null,"role": Database["public"]['Enums']["platform_role"],"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"granted_by"?: string | null,"role"?: Database["public"]['Enums']["platform_role"],"user_id"?: string
                  }
                  Relationships: [
                    
                  ]
                },"portfolio_consents": {
                  Row: {
                    "customer_id": string,"granted_at": string,"id": string,"revoked_at": string | null,"salon_id": string,"source_media_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "customer_id": string,"granted_at"?: string,"id"?: string,"revoked_at"?: string | null,"salon_id": string,"source_media_id": string
                  }
                  Update: {
                    "customer_id"?: string,"granted_at"?: string,"id"?: string,"revoked_at"?: string | null,"salon_id"?: string,"source_media_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "portfolio_consents_salon_id_fkey"
      columns: ["salon_id"]
isOneToOne: false
      referencedRelation: "salons"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "portfolio_consents_source_media_id_fkey"
      columns: ["source_media_id"]
isOneToOne: false
      referencedRelation: "media"
      referencedColumns: ["id"]
    }
                  ]
                },"profiles": {
                  Row: {
                    "account_type": Database["public"]['Enums']["account_type"],"avatar_path": string | null,"created_at": string,"full_name": string,"id": string,"locale": Database["public"]['Enums']["app_locale"],"phone": string | null,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "account_type"?: Database["public"]['Enums']["account_type"],"avatar_path"?: string | null,"created_at"?: string,"full_name"?: string,"id": string,"locale"?: Database["public"]['Enums']["app_locale"],"phone"?: string | null,"updated_at"?: string
                  }
                  Update: {
                    "account_type"?: Database["public"]['Enums']["account_type"],"avatar_path"?: string | null,"created_at"?: string,"full_name"?: string,"id"?: string,"locale"?: Database["public"]['Enums']["app_locale"],"phone"?: string | null,"updated_at"?: string
                  }
                  Relationships: [
                    
                  ]
                },"push_tokens": {
                  Row: {
                    "created_at": string,"id": string,"last_seen_at": string,"platform": string,"token": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id"?: string,"last_seen_at"?: string,"platform": string,"token": string,"user_id"?: string
                  }
                  Update: {
                    "created_at"?: string,"id"?: string,"last_seen_at"?: string,"platform"?: string,"token"?: string,"user_id"?: string
                  }
                  Relationships: [
                    
                  ]
                },"regions": {
                  Row: {
                    "code": string,"created_at": string,"id": string,"is_active": boolean,"name_ar": string,"name_en": string,"name_fr": string,"sort_order": number,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "code": string,"created_at"?: string,"id"?: string,"is_active"?: boolean,"name_ar": string,"name_en": string,"name_fr": string,"sort_order"?: number,"updated_at"?: string
                  }
                  Update: {
                    "code"?: string,"created_at"?: string,"id"?: string,"is_active"?: boolean,"name_ar"?: string,"name_en"?: string,"name_fr"?: string,"sort_order"?: number,"updated_at"?: string
                  }
                  Relationships: [
                    
                  ]
                },"reviews": {
                  Row: {
                    "booking_id": string,"comment": string | null,"created_at": string,"customer_id": string | null,"id": string,"rating": number,"reviewer_name": string | null,"salon_id": string,"salon_replied_at": string | null,"salon_reply": string | null,"status": Database["public"]['Enums']["review_status"],"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "booking_id": string,"comment"?: string | null,"created_at"?: string,"customer_id"?: string | null,"id"?: string,"rating": number,"reviewer_name"?: string | null,"salon_id": string,"salon_replied_at"?: string | null,"salon_reply"?: string | null,"status"?: Database["public"]['Enums']["review_status"],"updated_at"?: string
                  }
                  Update: {
                    "booking_id"?: string,"comment"?: string | null,"created_at"?: string,"customer_id"?: string | null,"id"?: string,"rating"?: number,"reviewer_name"?: string | null,"salon_id"?: string,"salon_replied_at"?: string | null,"salon_reply"?: string | null,"status"?: Database["public"]['Enums']["review_status"],"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "reviews_booking_fk"
      columns: ["salon_id","booking_id"]
isOneToOne: false
      referencedRelation: "bookings"
      referencedColumns: ["salon_id","id"]
    },{
      foreignKeyName: "reviews_salon_id_fkey"
      columns: ["salon_id"]
isOneToOne: false
      referencedRelation: "salons"
      referencedColumns: ["id"]
    }
                  ]
                },"salon_categories": {
                  Row: {
                    "created_at": string,"id": string,"is_active": boolean,"name_ar": string,"name_en": string,"name_fr": string,"slug": string,"sort_order": number,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id"?: string,"is_active"?: boolean,"name_ar": string,"name_en": string,"name_fr": string,"slug": string,"sort_order"?: number,"updated_at"?: string
                  }
                  Update: {
                    "created_at"?: string,"id"?: string,"is_active"?: boolean,"name_ar"?: string,"name_en"?: string,"name_fr"?: string,"slug"?: string,"sort_order"?: number,"updated_at"?: string
                  }
                  Relationships: [
                    
                  ]
                },"salon_category_links": {
                  Row: {
                    "category_id": string,"salon_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "category_id": string,"salon_id": string
                  }
                  Update: {
                    "category_id"?: string,"salon_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "salon_category_links_category_id_fkey"
      columns: ["category_id"]
isOneToOne: false
      referencedRelation: "salon_categories"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "salon_category_links_salon_id_fkey"
      columns: ["salon_id"]
isOneToOne: false
      referencedRelation: "salons"
      referencedColumns: ["id"]
    }
                  ]
                },"salon_hours": {
                  Row: {
                    "closes_at": string,"created_at": string,"id": string,"opens_at": string,"salon_id": string,"updated_at": string,"weekday": number
                  }
                  ComputedFields: never
                  Insert: {
                    "closes_at": string,"created_at"?: string,"id"?: string,"opens_at": string,"salon_id": string,"updated_at"?: string,"weekday": number
                  }
                  Update: {
                    "closes_at"?: string,"created_at"?: string,"id"?: string,"opens_at"?: string,"salon_id"?: string,"updated_at"?: string,"weekday"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "salon_hours_salon_id_fkey"
      columns: ["salon_id"]
isOneToOne: false
      referencedRelation: "salons"
      referencedColumns: ["id"]
    }
                  ]
                },"salon_members": {
                  Row: {
                    "created_at": string,"id": string,"role": Database["public"]['Enums']["salon_member_role"],"salon_id": string,"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id"?: string,"role": Database["public"]['Enums']["salon_member_role"],"salon_id": string,"updated_at"?: string,"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"id"?: string,"role"?: Database["public"]['Enums']["salon_member_role"],"salon_id"?: string,"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "salon_members_salon_id_fkey"
      columns: ["salon_id"]
isOneToOne: false
      referencedRelation: "salons"
      referencedColumns: ["id"]
    }
                  ]
                },"salons": {
                  Row: {
                    "address_line": string | null,"audience": Database["public"]['Enums']["salon_audience"],"booking_mode": Database["public"]['Enums']["booking_mode"],"cancellation_cutoff_minutes": number,"city_id": string,"cover_path": string | null,"created_at": string,"created_by": string | null,"deleted_at": string | null,"description": string | null,"email": string | null,"id": string,"is_verified": boolean,"latitude": number | null,"logo_path": string | null,"longitude": number | null,"max_advance_days": number,"min_lead_time_minutes": number,"name": string,"neighborhood_id": string | null,"pending_expiry_minutes": number,"phone": string | null,"published_at": string | null,"rating_avg": number | null,"rating_count": number,"search_name": string,"slot_interval_minutes": number,"slug": string,"status": Database["public"]['Enums']["salon_status"],"suspended_at": string | null,"suspension_reason": string | null,"timezone": string,"updated_at": string,"verified_at": string | null,"whatsapp": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "address_line"?: string | null,"audience": Database["public"]['Enums']["salon_audience"],"booking_mode"?: Database["public"]['Enums']["booking_mode"],"cancellation_cutoff_minutes"?: number,"city_id": string,"cover_path"?: string | null,"created_at"?: string,"created_by"?: string | null,"deleted_at"?: string | null,"description"?: string | null,"email"?: string | null,"id"?: string,"is_verified"?: boolean,"latitude"?: number | null,"logo_path"?: string | null,"longitude"?: number | null,"max_advance_days"?: number,"min_lead_time_minutes"?: number,"name": string,"neighborhood_id"?: string | null,"pending_expiry_minutes"?: number,"phone"?: string | null,"published_at"?: string | null,"rating_avg"?: number | null,"rating_count"?: number,"search_name": string,"slot_interval_minutes"?: number,"slug": string,"status"?: Database["public"]['Enums']["salon_status"],"suspended_at"?: string | null,"suspension_reason"?: string | null,"timezone"?: string,"updated_at"?: string,"verified_at"?: string | null,"whatsapp"?: string | null
                  }
                  Update: {
                    "address_line"?: string | null,"audience"?: Database["public"]['Enums']["salon_audience"],"booking_mode"?: Database["public"]['Enums']["booking_mode"],"cancellation_cutoff_minutes"?: number,"city_id"?: string,"cover_path"?: string | null,"created_at"?: string,"created_by"?: string | null,"deleted_at"?: string | null,"description"?: string | null,"email"?: string | null,"id"?: string,"is_verified"?: boolean,"latitude"?: number | null,"logo_path"?: string | null,"longitude"?: number | null,"max_advance_days"?: number,"min_lead_time_minutes"?: number,"name"?: string,"neighborhood_id"?: string | null,"pending_expiry_minutes"?: number,"phone"?: string | null,"published_at"?: string | null,"rating_avg"?: number | null,"rating_count"?: number,"search_name"?: string,"slot_interval_minutes"?: number,"slug"?: string,"status"?: Database["public"]['Enums']["salon_status"],"suspended_at"?: string | null,"suspension_reason"?: string | null,"timezone"?: string,"updated_at"?: string,"verified_at"?: string | null,"whatsapp"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "salons_city_id_fkey"
      columns: ["city_id"]
isOneToOne: false
      referencedRelation: "cities"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "salons_neighborhood_in_city_fk"
      columns: ["city_id","neighborhood_id"]
isOneToOne: false
      referencedRelation: "neighborhoods"
      referencedColumns: ["city_id","id"]
    }
                  ]
                },"service_categories": {
                  Row: {
                    "created_at": string,"id": string,"is_active": boolean,"name_ar": string,"name_en": string,"name_fr": string,"slug": string,"sort_order": number,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id"?: string,"is_active"?: boolean,"name_ar": string,"name_en": string,"name_fr": string,"slug": string,"sort_order"?: number,"updated_at"?: string
                  }
                  Update: {
                    "created_at"?: string,"id"?: string,"is_active"?: boolean,"name_ar"?: string,"name_en"?: string,"name_fr"?: string,"slug"?: string,"sort_order"?: number,"updated_at"?: string
                  }
                  Relationships: [
                    
                  ]
                },"services": {
                  Row: {
                    "booking_mode_override": Database["public"]['Enums']["booking_mode"] | null,"buffer_minutes": number,"category_id": string | null,"created_at": string,"currency": string,"deleted_at": string | null,"description": string | null,"duration_minutes": number,"id": string,"is_active": boolean,"name": string,"price_minor": number | null,"price_type": Database["public"]['Enums']["price_type"],"salon_id": string,"sort_order": number,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "booking_mode_override"?: Database["public"]['Enums']["booking_mode"] | null,"buffer_minutes"?: number,"category_id"?: string | null,"created_at"?: string,"currency"?: string,"deleted_at"?: string | null,"description"?: string | null,"duration_minutes": number,"id"?: string,"is_active"?: boolean,"name": string,"price_minor"?: number | null,"price_type"?: Database["public"]['Enums']["price_type"],"salon_id": string,"sort_order"?: number,"updated_at"?: string
                  }
                  Update: {
                    "booking_mode_override"?: Database["public"]['Enums']["booking_mode"] | null,"buffer_minutes"?: number,"category_id"?: string | null,"created_at"?: string,"currency"?: string,"deleted_at"?: string | null,"description"?: string | null,"duration_minutes"?: number,"id"?: string,"is_active"?: boolean,"name"?: string,"price_minor"?: number | null,"price_type"?: Database["public"]['Enums']["price_type"],"salon_id"?: string,"sort_order"?: number,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "services_category_id_fkey"
      columns: ["category_id"]
isOneToOne: false
      referencedRelation: "service_categories"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "services_salon_id_fkey"
      columns: ["salon_id"]
isOneToOne: false
      referencedRelation: "salons"
      referencedColumns: ["id"]
    }
                  ]
                },"staff": {
                  Row: {
                    "avatar_path": string | null,"bio": string | null,"created_at": string,"deleted_at": string | null,"display_name": string,"id": string,"is_active": boolean,"is_bookable": boolean,"salon_id": string,"sort_order": number,"updated_at": string,"user_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "avatar_path"?: string | null,"bio"?: string | null,"created_at"?: string,"deleted_at"?: string | null,"display_name": string,"id"?: string,"is_active"?: boolean,"is_bookable"?: boolean,"salon_id": string,"sort_order"?: number,"updated_at"?: string,"user_id"?: string | null
                  }
                  Update: {
                    "avatar_path"?: string | null,"bio"?: string | null,"created_at"?: string,"deleted_at"?: string | null,"display_name"?: string,"id"?: string,"is_active"?: boolean,"is_bookable"?: boolean,"salon_id"?: string,"sort_order"?: number,"updated_at"?: string,"user_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "staff_salon_id_fkey"
      columns: ["salon_id"]
isOneToOne: false
      referencedRelation: "salons"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "staff_salon_member_fk"
      columns: ["salon_id","user_id"]
isOneToOne: false
      referencedRelation: "salon_members"
      referencedColumns: ["salon_id","user_id"]
    }
                  ]
                },"staff_hours": {
                  Row: {
                    "created_at": string,"ends_at": string,"id": string,"salon_id": string,"staff_id": string,"starts_at": string,"updated_at": string,"weekday": number
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"ends_at": string,"id"?: string,"salon_id": string,"staff_id": string,"starts_at": string,"updated_at"?: string,"weekday": number
                  }
                  Update: {
                    "created_at"?: string,"ends_at"?: string,"id"?: string,"salon_id"?: string,"staff_id"?: string,"starts_at"?: string,"updated_at"?: string,"weekday"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "staff_hours_staff_fk"
      columns: ["salon_id","staff_id"]
isOneToOne: false
      referencedRelation: "staff"
      referencedColumns: ["salon_id","id"]
    }
                  ]
                },"staff_services": {
                  Row: {
                    "salon_id": string,"service_id": string,"staff_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "salon_id": string,"service_id": string,"staff_id": string
                  }
                  Update: {
                    "salon_id"?: string,"service_id"?: string,"staff_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "staff_services_service_fk"
      columns: ["salon_id","service_id"]
isOneToOne: false
      referencedRelation: "services"
      referencedColumns: ["salon_id","id"]
    },{
      foreignKeyName: "staff_services_staff_fk"
      columns: ["salon_id","staff_id"]
isOneToOne: false
      referencedRelation: "staff"
      referencedColumns: ["salon_id","id"]
    }
                  ]
                }
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "accept_salon_invitation":
{ Args: { "p_invitation_id": string }; Returns: {
              "created_at": string,
"id": string,
"role": Database["public"]['Enums']["salon_member_role"],
"salon_id": string,
"updated_at": string,
"user_id": string
            }
                          SetofOptions: {
        from: "*"
        to: "salon_members"
        isOneToOne: true
        isSetofReturn: false
      } },
"admin_list_users":
{ Args: { "p_limit"?: number,"p_offset"?: number,"p_query"?: string }; Returns: {
              "account_type": Database["public"]['Enums']["account_type"],"created_at": string,"email": string,"full_name": string,"id": string,"last_sign_in_at": string,"platform_role": Database["public"]['Enums']["platform_role"]
            }[]
                           },
"admin_platform_stats":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"admin_set_platform_role":
{ Args: { "p_role": Database["public"]['Enums']["platform_role"],"p_user_id": string }; Returns: undefined
                           },
"admin_set_salon_suspended":
{ Args: { "p_reason"?: string,"p_salon_id": string,"p_suspended": boolean }; Returns: {
              "address_line": string | null,
"audience": Database["public"]['Enums']["salon_audience"],
"booking_mode": Database["public"]['Enums']["booking_mode"],
"cancellation_cutoff_minutes": number,
"city_id": string,
"cover_path": string | null,
"created_at": string,
"created_by": string | null,
"deleted_at": string | null,
"description": string | null,
"email": string | null,
"id": string,
"is_verified": boolean,
"latitude": number | null,
"logo_path": string | null,
"longitude": number | null,
"max_advance_days": number,
"min_lead_time_minutes": number,
"name": string,
"neighborhood_id": string | null,
"pending_expiry_minutes": number,
"phone": string | null,
"published_at": string | null,
"rating_avg": number | null,
"rating_count": number,
"search_name": string,
"slot_interval_minutes": number,
"slug": string,
"status": Database["public"]['Enums']["salon_status"],
"suspended_at": string | null,
"suspension_reason": string | null,
"timezone": string,
"updated_at": string,
"verified_at": string | null,
"whatsapp": string | null
            }
                          SetofOptions: {
        from: "*"
        to: "salons"
        isOneToOne: true
        isSetofReturn: false
      } },
"admin_set_salon_verified":
{ Args: { "p_salon_id": string,"p_verified": boolean }; Returns: {
              "address_line": string | null,
"audience": Database["public"]['Enums']["salon_audience"],
"booking_mode": Database["public"]['Enums']["booking_mode"],
"cancellation_cutoff_minutes": number,
"city_id": string,
"cover_path": string | null,
"created_at": string,
"created_by": string | null,
"deleted_at": string | null,
"description": string | null,
"email": string | null,
"id": string,
"is_verified": boolean,
"latitude": number | null,
"logo_path": string | null,
"longitude": number | null,
"max_advance_days": number,
"min_lead_time_minutes": number,
"name": string,
"neighborhood_id": string | null,
"pending_expiry_minutes": number,
"phone": string | null,
"published_at": string | null,
"rating_avg": number | null,
"rating_count": number,
"search_name": string,
"slot_interval_minutes": number,
"slug": string,
"status": Database["public"]['Enums']["salon_status"],
"suspended_at": string | null,
"suspension_reason": string | null,
"timezone": string,
"updated_at": string,
"verified_at": string | null,
"whatsapp": string | null
            }
                          SetofOptions: {
        from: "*"
        to: "salons"
        isOneToOne: true
        isSetofReturn: false
      } },
"claim_notification_deliveries":
{ Args: { "p_limit"?: number }; Returns: {
              "attempts": number,"channel": Database["public"]['Enums']["notification_channel"],"delivery_id": number,"notification_id": string,"payload": Json,"recipient_email": string,"recipient_locale": Database["public"]['Enums']["app_locale"],"type": Database["public"]['Enums']["notification_type"]
            }[]
                           },
"claim_portfolio_media_cleanup":
{ Args: { "p_limit"?: number }; Returns: {
              "bucket": string,"cleanup_id": number,"object_path": string
            }[]
                           },
"complete_notification_delivery":
{ Args: { "p_delivery_id": number,"p_error"?: string,"p_provider_message_id"?: string,"p_status": Database["public"]['Enums']["delivery_status"] }; Returns: undefined
                           },
"complete_portfolio_media_cleanup":
{ Args: { "p_cleaned": boolean,"p_cleanup_id": number }; Returns: boolean
                           },
"create_booking":
{ Args: { "p_customer_note"?: string,"p_idempotency_key"?: string,"p_salon_id": string,"p_service_ids": (string)[],"p_source"?: Database["public"]['Enums']["booking_source"],"p_staff_id"?: string,"p_start_at": string }; Returns: {
              "blocked_until": string,
"booking_mode": Database["public"]['Enums']["booking_mode"],
"cancellation_reason": string | null,
"client_profile_id": string,
"created_at": string,
"created_by": string | null,
"currency": string,
"customer_id": string | null,
"customer_note": string | null,
"end_at": string,
"expires_at": string | null,
"id": string,
"idempotency_key": string | null,
"request_hash": string | null,
"salon_id": string,
"source": Database["public"]['Enums']["booking_source"],
"staff_id": string,
"start_at": string,
"status": Database["public"]['Enums']["booking_status"],
"status_changed_at": string,
"total_duration_minutes": number,
"total_price_minor": number | null,
"updated_at": string
            }
                          SetofOptions: {
        from: "*"
        to: "bookings"
        isOneToOne: true
        isSetofReturn: false
      } },
"create_salon":
{ Args: { "p_audience": Database["public"]['Enums']["salon_audience"],"p_category_ids": (string)[],"p_city_id": string,"p_name": string,"p_neighborhood_id"?: string }; Returns: {
              "address_line": string | null,
"audience": Database["public"]['Enums']["salon_audience"],
"booking_mode": Database["public"]['Enums']["booking_mode"],
"cancellation_cutoff_minutes": number,
"city_id": string,
"cover_path": string | null,
"created_at": string,
"created_by": string | null,
"deleted_at": string | null,
"description": string | null,
"email": string | null,
"id": string,
"is_verified": boolean,
"latitude": number | null,
"logo_path": string | null,
"longitude": number | null,
"max_advance_days": number,
"min_lead_time_minutes": number,
"name": string,
"neighborhood_id": string | null,
"pending_expiry_minutes": number,
"phone": string | null,
"published_at": string | null,
"rating_avg": number | null,
"rating_count": number,
"search_name": string,
"slot_interval_minutes": number,
"slug": string,
"status": Database["public"]['Enums']["salon_status"],
"suspended_at": string | null,
"suspension_reason": string | null,
"timezone": string,
"updated_at": string,
"verified_at": string | null,
"whatsapp": string | null
            }
                          SetofOptions: {
        from: "*"
        to: "salons"
        isOneToOne: true
        isSetofReturn: false
      } },
"create_salon_booking":
{ Args: { "p_client_name": string,"p_client_phone"?: string,"p_idempotency_key"?: string,"p_note"?: string,"p_salon_id": string,"p_service_ids": (string)[],"p_staff_id": string,"p_start_at": string }; Returns: {
              "blocked_until": string,
"booking_mode": Database["public"]['Enums']["booking_mode"],
"cancellation_reason": string | null,
"client_profile_id": string,
"created_at": string,
"created_by": string | null,
"currency": string,
"customer_id": string | null,
"customer_note": string | null,
"end_at": string,
"expires_at": string | null,
"id": string,
"idempotency_key": string | null,
"request_hash": string | null,
"salon_id": string,
"source": Database["public"]['Enums']["booking_source"],
"staff_id": string,
"start_at": string,
"status": Database["public"]['Enums']["booking_status"],
"status_changed_at": string,
"total_duration_minutes": number,
"total_price_minor": number | null,
"updated_at": string
            }
                          SetofOptions: {
        from: "*"
        to: "bookings"
        isOneToOne: true
        isSetofReturn: false
      } },
"get_available_dates":
{ Args: { "p_days"?: number,"p_from": string,"p_salon_id": string,"p_service_ids": (string)[],"p_staff_id"?: string }; Returns: string[]
                           },
"get_available_slots":
{ Args: { "p_local_date": string,"p_salon_id": string,"p_service_ids": (string)[],"p_staff_id"?: string }; Returns: {
              "end_at": string,"staff_id": string,"start_at": string
            }[]
                           },
"get_salon_calendar":
{ Args: { "p_from": string,"p_limit"?: number,"p_offset"?: number,"p_salon_id": string,"p_to": string }; Returns: {
              "client_name": string,"client_phone": string,"client_profile_id": string,"end_at": string,"id": string,"services": (string)[],"staff_id": string,"staff_name": string,"start_at": string,"status": Database["public"]['Enums']["booking_status"]
            }[]
                           },
"get_salon_clients":
{ Args: { "p_limit"?: number,"p_offset"?: number,"p_query"?: string,"p_salon_id": string }; Returns: {
              "appointment_count": number,"client_profile_id": string,"completed_count": number,"display_name": string,"email": string,"first_visit_at": string,"history_count": number,"last_history_at": string,"last_visit_at": string,"next_appointment_at": string,"no_show_count": number,"phone": string,"recent_services": (string)[],"upcoming_count": number
            }[]
                           },
"get_salon_page":
{ Args: { "p_slug": string }; Returns: Json
                           },
"get_salon_stats":
{ Args: { "p_from": string,"p_salon_id": string,"p_to": string }; Returns: {
              "appointment_count": number,"cancelled_count": number,"completed_count": number,"completed_revenue_minor": number,"confirmed_count": number,"expired_count": number,"no_show_count": number,"pending_count": number,"rejected_count": number,"unique_client_count": number
            }[]
                           },
"grant_portfolio_consent":
{ Args: { "p_source_media_id": string }; Returns: {
              "customer_id": string,
"granted_at": string,
"id": string,
"revoked_at": string | null,
"salon_id": string,
"source_media_id": string
            }
                          SetofOptions: {
        from: "*"
        to: "portfolio_consents"
        isOneToOne: true
        isSetofReturn: false
      } },
"invite_salon_member":
{ Args: { "p_email": string,"p_role": Database["public"]['Enums']["salon_member_role"],"p_salon_id": string }; Returns: {
              "expires_at": string,"invitation_id": string,"invited_email": string,"role": Database["public"]['Enums']["salon_member_role"]
            }[]
                           },
"moderate_review":
{ Args: { "p_reason"?: string,"p_review_id": string,"p_status": Database["public"]['Enums']["review_status"] }; Returns: {
              "booking_id": string,
"comment": string | null,
"created_at": string,
"customer_id": string | null,
"id": string,
"rating": number,
"reviewer_name": string | null,
"salon_id": string,
"salon_replied_at": string | null,
"salon_reply": string | null,
"status": Database["public"]['Enums']["review_status"],
"updated_at": string
            }
                          SetofOptions: {
        from: "*"
        to: "reviews"
        isOneToOne: true
        isSetofReturn: false
      } },
"my_bookings":
{ Args: { "p_limit"?: number,"p_offset"?: number,"p_scope"?: string }; Returns: {
              "can_cancel": boolean,"can_review": boolean,"cancellation_reason": string,"created_at": string,"currency": string,"customer_note": string,"end_at": string,"id": string,"review_id": string,"salon_id": string,"salon_name": string,"salon_published": boolean,"salon_slug": string,"services": (string)[],"staff_display_name": string,"start_at": string,"start_local": string,"status": Database["public"]['Enums']["booking_status"],"total_price_minor": number
            }[]
                           },
"my_favorites":
{ Args: Record<PropertyKey, never>; Returns: {
              "audience": Database["public"]['Enums']["salon_audience"],"category_slugs": (string)[],"city_id": string,"city_name_ar": string,"city_name_en": string,"city_name_fr": string,"city_slug": string,"cover_path": string,"id": string,"is_verified": boolean,"logo_path": string,"min_price_minor": number,"name": string,"neighborhood_name_ar": string,"neighborhood_name_en": string,"neighborhood_name_fr": string,"rating_avg": number,"rating_count": number,"slug": string
            }[]
                           },
"publish_salon":
{ Args: { "p_salon_id": string }; Returns: {
              "address_line": string | null,
"audience": Database["public"]['Enums']["salon_audience"],
"booking_mode": Database["public"]['Enums']["booking_mode"],
"cancellation_cutoff_minutes": number,
"city_id": string,
"cover_path": string | null,
"created_at": string,
"created_by": string | null,
"deleted_at": string | null,
"description": string | null,
"email": string | null,
"id": string,
"is_verified": boolean,
"latitude": number | null,
"logo_path": string | null,
"longitude": number | null,
"max_advance_days": number,
"min_lead_time_minutes": number,
"name": string,
"neighborhood_id": string | null,
"pending_expiry_minutes": number,
"phone": string | null,
"published_at": string | null,
"rating_avg": number | null,
"rating_count": number,
"search_name": string,
"slot_interval_minutes": number,
"slug": string,
"status": Database["public"]['Enums']["salon_status"],
"suspended_at": string | null,
"suspension_reason": string | null,
"timezone": string,
"updated_at": string,
"verified_at": string | null,
"whatsapp": string | null
            }
                          SetofOptions: {
        from: "*"
        to: "salons"
        isOneToOne: true
        isSetofReturn: false
      } },
"reply_to_review":
{ Args: { "p_reply": string,"p_review_id": string }; Returns: {
              "booking_id": string,
"comment": string | null,
"created_at": string,
"customer_id": string | null,
"id": string,
"rating": number,
"reviewer_name": string | null,
"salon_id": string,
"salon_replied_at": string | null,
"salon_reply": string | null,
"status": Database["public"]['Enums']["review_status"],
"updated_at": string
            }
                          SetofOptions: {
        from: "*"
        to: "reviews"
        isOneToOne: true
        isSetofReturn: false
      } },
"report_content":
{ Args: { "p_details"?: string,"p_reason": string,"p_target_id": string,"p_target_type": Database["public"]['Enums']["report_target"] }; Returns: {
              "created_at": string,
"details": string | null,
"id": string,
"reason": string,
"reporter_id": string | null,
"resolution_note": string | null,
"resolved_at": string | null,
"resolved_by": string | null,
"status": Database["public"]['Enums']["report_status"],
"target_id": string,
"target_type": Database["public"]['Enums']["report_target"],
"updated_at": string
            }
                          SetofOptions: {
        from: "*"
        to: "content_reports"
        isOneToOne: true
        isSetofReturn: false
      } },
"resolve_report":
{ Args: { "p_note"?: string,"p_report_id": string,"p_status": Database["public"]['Enums']["report_status"] }; Returns: {
              "created_at": string,
"details": string | null,
"id": string,
"reason": string,
"reporter_id": string | null,
"resolution_note": string | null,
"resolved_at": string | null,
"resolved_by": string | null,
"status": Database["public"]['Enums']["report_status"],
"target_id": string,
"target_type": Database["public"]['Enums']["report_target"],
"updated_at": string
            }
                          SetofOptions: {
        from: "*"
        to: "content_reports"
        isOneToOne: true
        isSetofReturn: false
      } },
"revoke_portfolio_consent":
{ Args: { "p_consent_id": string }; Returns: boolean
                           },
"revoke_salon_invitation":
{ Args: { "p_invitation_id": string }; Returns: boolean
                           },
"search_salons":
{ Args: { "p_audience"?: Database["public"]['Enums']["salon_audience"],"p_city_id"?: string,"p_limit"?: number,"p_neighborhood_id"?: string,"p_offset"?: number,"p_query"?: string,"p_salon_category"?: string,"p_service_category"?: string }; Returns: {
              "audience": Database["public"]['Enums']["salon_audience"],"category_slugs": (string)[],"city_id": string,"city_name_ar": string,"city_name_en": string,"city_name_fr": string,"city_slug": string,"cover_path": string,"id": string,"is_verified": boolean,"logo_path": string,"min_price_minor": number,"name": string,"neighborhood_name_ar": string,"neighborhood_name_en": string,"neighborhood_name_fr": string,"rating_avg": number,"rating_count": number,"slug": string,"total_count": number
            }[]
                           },
"submit_review":
{ Args: { "p_booking_id": string,"p_comment"?: string,"p_rating": number }; Returns: {
              "booking_id": string,
"comment": string | null,
"created_at": string,
"customer_id": string | null,
"id": string,
"rating": number,
"reviewer_name": string | null,
"salon_id": string,
"salon_replied_at": string | null,
"salon_reply": string | null,
"status": Database["public"]['Enums']["review_status"],
"updated_at": string
            }
                          SetofOptions: {
        from: "*"
        to: "reviews"
        isOneToOne: true
        isSetofReturn: false
      } },
"transition_booking":
{ Args: { "p_booking_id": string,"p_reason"?: string,"p_to_status": Database["public"]['Enums']["booking_status"] }; Returns: {
              "blocked_until": string,
"booking_mode": Database["public"]['Enums']["booking_mode"],
"cancellation_reason": string | null,
"client_profile_id": string,
"created_at": string,
"created_by": string | null,
"currency": string,
"customer_id": string | null,
"customer_note": string | null,
"end_at": string,
"expires_at": string | null,
"id": string,
"idempotency_key": string | null,
"request_hash": string | null,
"salon_id": string,
"source": Database["public"]['Enums']["booking_source"],
"staff_id": string,
"start_at": string,
"status": Database["public"]['Enums']["booking_status"],
"status_changed_at": string,
"total_duration_minutes": number,
"total_price_minor": number | null,
"updated_at": string
            }
                          SetofOptions: {
        from: "*"
        to: "bookings"
        isOneToOne: true
        isSetofReturn: false
      } },
"unpublish_salon":
{ Args: { "p_salon_id": string }; Returns: {
              "address_line": string | null,
"audience": Database["public"]['Enums']["salon_audience"],
"booking_mode": Database["public"]['Enums']["booking_mode"],
"cancellation_cutoff_minutes": number,
"city_id": string,
"cover_path": string | null,
"created_at": string,
"created_by": string | null,
"deleted_at": string | null,
"description": string | null,
"email": string | null,
"id": string,
"is_verified": boolean,
"latitude": number | null,
"logo_path": string | null,
"longitude": number | null,
"max_advance_days": number,
"min_lead_time_minutes": number,
"name": string,
"neighborhood_id": string | null,
"pending_expiry_minutes": number,
"phone": string | null,
"published_at": string | null,
"rating_avg": number | null,
"rating_count": number,
"search_name": string,
"slot_interval_minutes": number,
"slug": string,
"status": Database["public"]['Enums']["salon_status"],
"suspended_at": string | null,
"suspension_reason": string | null,
"timezone": string,
"updated_at": string,
"verified_at": string | null,
"whatsapp": string | null
            }
                          SetofOptions: {
        from: "*"
        to: "salons"
        isOneToOne: true
        isSetofReturn: false
      } }
          }
          Enums: {
            "account_type": "customer"|"business","app_locale": "ar"|"fr"|"en","availability_exception_kind": "closure"|"time_off"|"break"|"extra_hours","booking_actor": "customer"|"salon"|"system"|"admin","booking_mode": "automatic"|"manual","booking_source": "marketplace_web"|"marketplace_mobile"|"salon_dashboard","booking_status": "pending"|"confirmed"|"rejected"|"cancelled"|"completed"|"no_show"|"expired","delivery_status": "pending"|"sending"|"sent"|"failed"|"skipped","media_purpose": "salon_logo"|"salon_cover"|"salon_gallery"|"staff_avatar"|"profile_avatar"|"booking_reference"|"client_history","notification_channel": "in_app"|"email"|"push"|"sms"|"whatsapp","notification_type": "booking_requested"|"booking_confirmed"|"booking_rejected"|"booking_cancelled"|"booking_expired"|"booking_reminder"|"booking_completed","platform_role": "admin"|"moderator","price_type": "fixed"|"starting_at"|"on_request","report_status": "open"|"reviewing"|"resolved"|"dismissed","report_target": "salon"|"review"|"user"|"media","review_status": "published"|"hidden"|"flagged","salon_audience": "men"|"women"|"unisex","salon_member_role": "owner"|"manager"|"staff","salon_status": "draft"|"published"|"suspended"
          }
          CompositeTypes: {
            [_ in never]: never
          }
        }
}

type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
  ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
      Row: infer R
    }
    ? R
    : never
  : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
  ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
      Insert: infer I
    }
    ? I
    : never
  : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
  ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
      Update: infer U
    }
    ? U
    : never
  : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
  ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
  : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never
> = PublicCompositeTypeNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
  ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
  : never

export const Constants = {
  "public": {
          Enums: {
            "account_type": ["customer", "business"],"app_locale": ["ar", "fr", "en"],"availability_exception_kind": ["closure", "time_off", "break", "extra_hours"],"booking_actor": ["customer", "salon", "system", "admin"],"booking_mode": ["automatic", "manual"],"booking_source": ["marketplace_web", "marketplace_mobile", "salon_dashboard"],"booking_status": ["pending", "confirmed", "rejected", "cancelled", "completed", "no_show", "expired"],"delivery_status": ["pending", "sending", "sent", "failed", "skipped"],"media_purpose": ["salon_logo", "salon_cover", "salon_gallery", "staff_avatar", "profile_avatar", "booking_reference", "client_history"],"notification_channel": ["in_app", "email", "push", "sms", "whatsapp"],"notification_type": ["booking_requested", "booking_confirmed", "booking_rejected", "booking_cancelled", "booking_expired", "booking_reminder", "booking_completed"],"platform_role": ["admin", "moderator"],"price_type": ["fixed", "starting_at", "on_request"],"report_status": ["open", "reviewing", "resolved", "dismissed"],"report_target": ["salon", "review", "user", "media"],"review_status": ["published", "hidden", "flagged"],"salon_audience": ["men", "women", "unisex"],"salon_member_role": ["owner", "manager", "staff"],"salon_status": ["draft", "published", "suspended"]
          }
        }
} as const
