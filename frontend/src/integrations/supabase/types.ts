export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "17.1"
  }
  public: {
    Tables: {
      activity_entries: {
        Row: {
          category: string
          connection_id: string | null
          created_at: string
          entry_date: string
          id: string
          label: string | null
          minutes: number
          notes: string | null
          sessions: number | null
          source: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          category: string
          connection_id?: string | null
          created_at?: string
          entry_date: string
          id?: string
          label?: string | null
          minutes: number
          notes?: string | null
          sessions?: number | null
          source?: string
          updated_at?: string
          user_id?: string
        }
        Update: {
          category?: string
          connection_id?: string | null
          created_at?: string
          entry_date?: string
          id?: string
          label?: string | null
          minutes?: number
          notes?: string | null
          sessions?: number | null
          source?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "activity_entries_connection_id_fkey"
            columns: ["connection_id"]
            isOneToOne: false
            referencedRelation: "app_connections"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "activity_entries_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["user_id"]
          },
        ]
      }
      app_connections: {
        Row: {
          app_name: string
          consented_at: string
          created_at: string
          disconnected_at: string | null
          id: string
          method: string
          status: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          app_name: string
          consented_at?: string
          created_at?: string
          disconnected_at?: string | null
          id?: string
          method?: string
          status?: string
          updated_at?: string
          user_id?: string
        }
        Update: {
          app_name?: string
          consented_at?: string
          created_at?: string
          disconnected_at?: string | null
          id?: string
          method?: string
          status?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "app_connections_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["user_id"]
          },
        ]
      }
      audit_log: {
        Row: {
          action: string
          created_at: string
          entity: string
          entity_id: string | null
          id: number
          user_id: string
        }
        ComputedFields: never
        Insert: {
          action: string
          created_at?: string
          entity: string
          entity_id?: string | null
          id?: never
          user_id: string
        }
        Update: {
          action?: string
          created_at?: string
          entity?: string
          entity_id?: string | null
          id?: never
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "audit_log_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["user_id"]
          },
        ]
      }
      consents: {
        Row: {
          created_at: string
          granted: boolean
          id: string
          kind: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          granted: boolean
          id?: string
          kind: string
          user_id?: string
        }
        Update: {
          created_at?: string
          granted?: boolean
          id?: string
          kind?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "consents_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["user_id"]
          },
        ]
      }
      daily_checkins: {
        Row: {
          anxiety: number
          created_at: string
          energy: number
          entry_date: string
          id: string
          mood: number
          notes: string | null
          overall_score: number
          physical_activity: number
          pressure: number
          sleep_quality: number
          social: number
          source: string
          stress: number
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          anxiety: number
          created_at?: string
          energy: number
          entry_date: string
          id?: string
          mood: number
          notes?: string | null
          overall_score: number
          physical_activity: number
          pressure: number
          sleep_quality: number
          social: number
          source?: string
          stress: number
          updated_at?: string
          user_id?: string
        }
        Update: {
          anxiety?: number
          created_at?: string
          energy?: number
          entry_date?: string
          id?: string
          mood?: number
          notes?: string | null
          overall_score?: number
          physical_activity?: number
          pressure?: number
          sleep_quality?: number
          social?: number
          source?: string
          stress?: number
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "daily_checkins_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["user_id"]
          },
        ]
      }
      legacy_submissions: {
        Row: {
          created_at: string
          features: NonNullable<Json>
          id: number
          legacy_user_id: number
          model_version: string
          prediction: number
        }
        ComputedFields: never
        Insert: {
          created_at: string
          features: NonNullable<Json>
          id: number
          legacy_user_id: number
          model_version: string
          prediction: number
        }
        Update: {
          created_at?: string
          features?: NonNullable<Json>
          id?: number
          legacy_user_id?: number
          model_version?: string
          prediction?: number
        }
        Relationships: [
          {
            foreignKeyName: "legacy_submissions_legacy_user_id_fkey"
            columns: ["legacy_user_id"]
            isOneToOne: false
            referencedRelation: "legacy_users"
            referencedColumns: ["id"]
          },
        ]
      }
      legacy_users: {
        Row: {
          claimed_at: string | null
          claimed_by: string | null
          created_at: string | null
          email: string
          id: number
          is_active: boolean
          profile: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          claimed_at?: string | null
          claimed_by?: string | null
          created_at?: string | null
          email: string
          id: number
          is_active?: boolean
          profile?: NonNullable<Json>
        }
        Update: {
          claimed_at?: string | null
          claimed_by?: string | null
          created_at?: string | null
          email?: string
          id?: number
          is_active?: boolean
          profile?: NonNullable<Json>
        }
        Relationships: []
      }
      notification_settings: {
        Row: {
          authorization_expiry: boolean
          created_at: string
          daily_checkin: boolean
          missing_entries: boolean
          reminder_time: string
          updated_at: string
          user_id: string
          weekly_summary: boolean
        }
        ComputedFields: never
        Insert: {
          authorization_expiry?: boolean
          created_at?: string
          daily_checkin?: boolean
          missing_entries?: boolean
          reminder_time?: string
          updated_at?: string
          user_id?: string
          weekly_summary?: boolean
        }
        Update: {
          authorization_expiry?: boolean
          created_at?: string
          daily_checkin?: boolean
          missing_entries?: boolean
          reminder_time?: string
          updated_at?: string
          user_id?: string
          weekly_summary?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "notification_settings_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["user_id"]
          },
        ]
      }
      profiles: {
        Row: {
          academic_level: string | null
          age: number | null
          avg_daily_usage_hours: number | null
          country: string | null
          created_at: string
          daily_unlocks: number | null
          date_of_birth: string | null
          focus_area: string | null
          full_name: string
          gender: string | null
          legacy_user_id: number | null
          most_used_platform: string | null
          onboarded_at: string | null
          physical_activity_hours: number | null
          purpose_of_use: string | null
          sleep_goal_hours: number | null
          sleep_hours_per_night: number | null
          stress_level: string | null
          study_hours: number | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          academic_level?: string | null
          age?: number | null
          avg_daily_usage_hours?: number | null
          country?: string | null
          created_at?: string
          daily_unlocks?: number | null
          date_of_birth?: string | null
          focus_area?: string | null
          full_name: string
          gender?: string | null
          legacy_user_id?: number | null
          most_used_platform?: string | null
          onboarded_at?: string | null
          physical_activity_hours?: number | null
          purpose_of_use?: string | null
          sleep_goal_hours?: number | null
          sleep_hours_per_night?: number | null
          stress_level?: string | null
          study_hours?: number | null
          updated_at?: string
          user_id: string
        }
        Update: {
          academic_level?: string | null
          age?: number | null
          avg_daily_usage_hours?: number | null
          country?: string | null
          created_at?: string
          daily_unlocks?: number | null
          date_of_birth?: string | null
          focus_area?: string | null
          full_name?: string
          gender?: string | null
          legacy_user_id?: number | null
          most_used_platform?: string | null
          onboarded_at?: string | null
          physical_activity_hours?: number | null
          purpose_of_use?: string | null
          sleep_goal_hours?: number | null
          sleep_hours_per_night?: number | null
          stress_level?: string | null
          study_hours?: number | null
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      referral_services: {
        Row: {
          booking_url: string | null
          city_or_campus: string | null
          cost: string | null
          created_at: string
          crisis_flag: boolean
          eligibility: string
          email: string | null
          id: string
          is_active: boolean
          languages: string[]
          last_verified: string | null
          name: string
          notes: string | null
          opening_hours: string | null
          phone: string | null
          service_type: string
          sort_order: number
          updated_at: string
          whatsapp: string | null
        }
        ComputedFields: never
        Insert: {
          booking_url?: string | null
          city_or_campus?: string | null
          cost?: string | null
          created_at?: string
          crisis_flag?: boolean
          eligibility?: string
          email?: string | null
          id?: string
          is_active?: boolean
          languages?: string[]
          last_verified?: string | null
          name: string
          notes?: string | null
          opening_hours?: string | null
          phone?: string | null
          service_type: string
          sort_order?: number
          updated_at?: string
          whatsapp?: string | null
        }
        Update: {
          booking_url?: string | null
          city_or_campus?: string | null
          cost?: string | null
          created_at?: string
          crisis_flag?: boolean
          eligibility?: string
          email?: string | null
          id?: string
          is_active?: boolean
          languages?: string[]
          last_verified?: string | null
          name?: string
          notes?: string | null
          opening_hours?: string | null
          phone?: string | null
          service_type?: string
          sort_order?: number
          updated_at?: string
          whatsapp?: string | null
        }
        Relationships: []
      }
      research_ids: {
        Row: {
          research_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          research_id?: string
          user_id: string
        }
        Update: {
          research_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "research_ids_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["user_id"]
          },
        ]
      }
      role_invites: {
        Row: {
          created_at: string
          email: string
          role: Database["public"]["Enums"]["app_role"]
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          email: string
          role: Database["public"]["Enums"]["app_role"]
        }
        Update: {
          created_at?: string
          email?: string
          role?: Database["public"]["Enums"]["app_role"]
        }
        Relationships: []
      }
      submissions: {
        Row: {
          created_at: string
          features: NonNullable<Json>
          id: number
          legacy_id: number | null
          model_version: string
          prediction: number
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          features: NonNullable<Json>
          id?: never
          legacy_id?: number | null
          model_version: string
          prediction: number
          user_id: string
        }
        Update: {
          created_at?: string
          features?: NonNullable<Json>
          id?: never
          legacy_id?: number | null
          model_version?: string
          prediction?: number
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "submissions_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["user_id"]
          },
        ]
      }
      user_roles: {
        Row: {
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: []
      }
    }
    Views: {
      current_consents: {
        Row: {
          created_at: string | null
          granted: boolean | null
          kind: string | null
          user_id: string | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "consents_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["user_id"]
          },
        ]
      }
    }
    Functions: {
      claim_legacy_account: { Args: { _user_id: string }; Returns: boolean }
      grant_invited_roles: { Args: { _user_id: string }; Returns: undefined }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      research_dataset: {
        Args: Record<PropertyKey, never>
        Returns: {
          anxiety: number
          break_minutes: number
          energy: number
          entertainment_minutes: number
          entry_date: string
          exercise_minutes: number
          mood: number
          other_minutes: number
          overall_score: number
          physical_activity: number
          pressure: number
          research_id: string
          screen_minutes: number
          sleep_minutes: number
          sleep_quality: number
          social: number
          social_minutes: number
          stress: number
          study_minutes: number
          training_eligible: boolean
          work_minutes: number
        }[]
      }
      research_overview: { Args: Record<PropertyKey, never>; Returns: Json }
    }
    Enums: {
      app_role: "admin" | "user"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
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
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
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
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {
      app_role: ["admin", "user"],
    },
  },
} as const
