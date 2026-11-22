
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
                    "address_line": string | null,"audience": Database["public"]['Enums']["salon_audience"],"booking_mode": Database["public"]['Enums']["booking_mode"],"cancellation_cutoff_minutes": number,"city_id": string,"cover_path": string | null,"created_at": string,"created_by": string | null,"deleted_at": string | null,"description": string | null,"email": string | null,"id": string,"is_verified": boolean,"latitude": number | null,"logo_path": string | null,"longitude": number | null,"max_advance_days": number,"min_lead_time_minutes": number,"name": string,"neighborhood_id": string | null,"pending_expiry_minutes": number,"phone": string | null,"published_at": string | null,"slot_interval_minutes": number,"slug": string,"status": Database["public"]['Enums']["salon_status"],"suspended_at": string | null,"suspension_reason": string | null,"timezone": string,"updated_at": string,"verified_at": string | null,"whatsapp": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "address_line"?: string | null,"audience": Database["public"]['Enums']["salon_audience"],"booking_mode"?: Database["public"]['Enums']["booking_mode"],"cancellation_cutoff_minutes"?: number,"city_id": string,"cover_path"?: string | null,"created_at"?: string,"created_by"?: string | null,"deleted_at"?: string | null,"description"?: string | null,"email"?: string | null,"id"?: string,"is_verified"?: boolean,"latitude"?: number | null,"logo_path"?: string | null,"longitude"?: number | null,"max_advance_days"?: number,"min_lead_time_minutes"?: number,"name": string,"neighborhood_id"?: string | null,"pending_expiry_minutes"?: number,"phone"?: string | null,"published_at"?: string | null,"slot_interval_minutes"?: number,"slug": string,"status"?: Database["public"]['Enums']["salon_status"],"suspended_at"?: string | null,"suspension_reason"?: string | null,"timezone"?: string,"updated_at"?: string,"verified_at"?: string | null,"whatsapp"?: string | null
                  }
                  Update: {
                    "address_line"?: string | null,"audience"?: Database["public"]['Enums']["salon_audience"],"booking_mode"?: Database["public"]['Enums']["booking_mode"],"cancellation_cutoff_minutes"?: number,"city_id"?: string,"cover_path"?: string | null,"created_at"?: string,"created_by"?: string | null,"deleted_at"?: string | null,"description"?: string | null,"email"?: string | null,"id"?: string,"is_verified"?: boolean,"latitude"?: number | null,"logo_path"?: string | null,"longitude"?: number | null,"max_advance_days"?: number,"min_lead_time_minutes"?: number,"name"?: string,"neighborhood_id"?: string | null,"pending_expiry_minutes"?: number,"phone"?: string | null,"published_at"?: string | null,"slot_interval_minutes"?: number,"slug"?: string,"status"?: Database["public"]['Enums']["salon_status"],"suspended_at"?: string | null,"suspension_reason"?: string | null,"timezone"?: string,"updated_at"?: string,"verified_at"?: string | null,"whatsapp"?: string | null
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
            "account_type": "customer"|"business","app_locale": "ar"|"fr"|"en","availability_exception_kind": "closure"|"time_off"|"break"|"extra_hours","booking_mode": "automatic"|"manual","platform_role": "admin"|"moderator","price_type": "fixed"|"starting_at"|"on_request","salon_audience": "men"|"women"|"unisex","salon_member_role": "owner"|"manager"|"staff","salon_status": "draft"|"published"|"suspended"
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
            "account_type": ["customer", "business"],"app_locale": ["ar", "fr", "en"],"availability_exception_kind": ["closure", "time_off", "break", "extra_hours"],"booking_mode": ["automatic", "manual"],"platform_role": ["admin", "moderator"],"price_type": ["fixed", "starting_at", "on_request"],"salon_audience": ["men", "women", "unisex"],"salon_member_role": ["owner", "manager", "staff"],"salon_status": ["draft", "published", "suspended"]
          }
        }
} as const
