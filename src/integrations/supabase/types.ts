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
    PostgrestVersion: "14.1"
  }
  public: {
    Tables: {
      ai_validation_logs: {
        Row: {
          ai_response: Json | null
          confidence: number | null
          created_at: string
          decision: Database["public"]["Enums"]["ai_decision"] | null
          id: string
          input_payload: Json
          request_id: string | null
        }
        Insert: {
          ai_response?: Json | null
          confidence?: number | null
          created_at?: string
          decision?: Database["public"]["Enums"]["ai_decision"] | null
          id?: string
          input_payload: Json
          request_id?: string | null
        }
        Update: {
          ai_response?: Json | null
          confidence?: number | null
          created_at?: string
          decision?: Database["public"]["Enums"]["ai_decision"] | null
          id?: string
          input_payload?: Json
          request_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "ai_validation_logs_request_id_fkey"
            columns: ["request_id"]
            isOneToOne: false
            referencedRelation: "requests"
            referencedColumns: ["id"]
          },
        ]
      }
      organizations: {
        Row: {
          allowed_domains: string[] | null
          code: string
          created_at: string
          id: string
          name: string
          updated_at: string
        }
        Insert: {
          allowed_domains?: string[] | null
          code: string
          created_at?: string
          id?: string
          name: string
          updated_at?: string
        }
        Update: {
          allowed_domains?: string[] | null
          code?: string
          created_at?: string
          id?: string
          name?: string
          updated_at?: string
        }
        Relationships: []
      }
      profiles: {
        Row: {
          avatar_url: string | null
          created_at: string
          email: string
          id: string
          name: string
          org_id: string | null
          role: Database["public"]["Enums"]["app_role"]
          updated_at: string
        }
        Insert: {
          avatar_url?: string | null
          created_at?: string
          email?: string
          id: string
          name?: string
          org_id?: string | null
          role?: Database["public"]["Enums"]["app_role"]
          updated_at?: string
        }
        Update: {
          avatar_url?: string | null
          created_at?: string
          email?: string
          id?: string
          name?: string
          org_id?: string | null
          role?: Database["public"]["Enums"]["app_role"]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "profiles_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      request_activity: {
        Row: {
          created_at: string
          created_by: string
          id: string
          is_internal: boolean | null
          message: string
          request_id: string
        }
        Insert: {
          created_at?: string
          created_by: string
          id?: string
          is_internal?: boolean | null
          message: string
          request_id: string
        }
        Update: {
          created_at?: string
          created_by?: string
          id?: string
          is_internal?: boolean | null
          message?: string
          request_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "request_activity_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "request_activity_request_id_fkey"
            columns: ["request_id"]
            isOneToOne: false
            referencedRelation: "requests"
            referencedColumns: ["id"]
          },
        ]
      }
      request_attachments: {
        Row: {
          created_at: string
          file_name: string
          file_size: number | null
          file_url: string
          id: string
          mime_type: string | null
          request_id: string
          uploaded_by: string | null
        }
        Insert: {
          created_at?: string
          file_name: string
          file_size?: number | null
          file_url: string
          id?: string
          mime_type?: string | null
          request_id: string
          uploaded_by?: string | null
        }
        Update: {
          created_at?: string
          file_name?: string
          file_size?: number | null
          file_url?: string
          id?: string
          mime_type?: string | null
          request_id?: string
          uploaded_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "request_attachments_request_id_fkey"
            columns: ["request_id"]
            isOneToOne: false
            referencedRelation: "requests"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "request_attachments_uploaded_by_fkey"
            columns: ["uploaded_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      requests: {
        Row: {
          ai_confidence: number | null
          ai_decision: Database["public"]["Enums"]["ai_decision"] | null
          ai_missing_info: Json | null
          ai_suggested_edits: Json | null
          created_at: string
          created_by: string
          description: string
          due_date: string | null
          environment: Database["public"]["Enums"]["request_environment"]
          id: string
          jira_key: string | null
          jira_url: string | null
          org_id: string | null
          platform: Database["public"]["Enums"]["request_platform"]
          priority: Database["public"]["Enums"]["request_priority"]
          product_module: Database["public"]["Enums"]["product_module"]
          region: string | null
          request_id: string | null
          request_type: Database["public"]["Enums"]["request_type"]
          status: Database["public"]["Enums"]["request_status"]
          title: string
          updated_at: string
        }
        Insert: {
          ai_confidence?: number | null
          ai_decision?: Database["public"]["Enums"]["ai_decision"] | null
          ai_missing_info?: Json | null
          ai_suggested_edits?: Json | null
          created_at?: string
          created_by: string
          description: string
          due_date?: string | null
          environment: Database["public"]["Enums"]["request_environment"]
          id?: string
          jira_key?: string | null
          jira_url?: string | null
          org_id?: string | null
          platform: Database["public"]["Enums"]["request_platform"]
          priority?: Database["public"]["Enums"]["request_priority"]
          product_module: Database["public"]["Enums"]["product_module"]
          region?: string | null
          request_id?: string | null
          request_type: Database["public"]["Enums"]["request_type"]
          status?: Database["public"]["Enums"]["request_status"]
          title: string
          updated_at?: string
        }
        Update: {
          ai_confidence?: number | null
          ai_decision?: Database["public"]["Enums"]["ai_decision"] | null
          ai_missing_info?: Json | null
          ai_suggested_edits?: Json | null
          created_at?: string
          created_by?: string
          description?: string
          due_date?: string | null
          environment?: Database["public"]["Enums"]["request_environment"]
          id?: string
          jira_key?: string | null
          jira_url?: string | null
          org_id?: string | null
          platform?: Database["public"]["Enums"]["request_platform"]
          priority?: Database["public"]["Enums"]["request_priority"]
          product_module?: Database["public"]["Enums"]["product_module"]
          region?: string | null
          request_id?: string | null
          request_type?: Database["public"]["Enums"]["request_type"]
          status?: Database["public"]["Enums"]["request_status"]
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "requests_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "requests_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      user_roles: {
        Row: {
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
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
      [_ in never]: never
    }
    Functions: {
      get_user_org: { Args: { _user_id: string }; Returns: string }
      get_user_role: {
        Args: { _user_id: string }
        Returns: Database["public"]["Enums"]["app_role"]
      }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      is_admin_or_internal: { Args: { _user_id: string }; Returns: boolean }
    }
    Enums: {
      ai_decision:
        | "Approved"
        | "Needs More Info"
        | "Not a Valid Request"
        | "Possible Duplicate"
      app_role: "client_user" | "internal_user" | "admin"
      product_module:
        | "IDV"
        | "AML"
        | "Name Screening"
        | "Risk Rating"
        | "Ops Hub"
        | "SDK"
        | "Other"
        | "Idenfo Direct"
      request_environment: "Production" | "UAT" | "Dev"
      request_platform: "Web" | "Android" | "iOS" | "Backend/API" | "Other"
      request_priority: "Low" | "Medium" | "High" | "Critical"
      request_region: "UK" | "UAE" | "PK" | "Other"
      request_status: "Open" | "In Progress" | "Blocked" | "Resolved"
      request_type: "Support" | "Bug" | "New Feature" | "Other"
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
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never,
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
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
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
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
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
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never,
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
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never,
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
      ai_decision: [
        "Approved",
        "Needs More Info",
        "Not a Valid Request",
        "Possible Duplicate",
      ],
      app_role: ["client_user", "internal_user", "admin"],
      product_module: [
        "IDV",
        "AML",
        "Name Screening",
        "Risk Rating",
        "Ops Hub",
        "SDK",
        "Other",
        "Idenfo Direct",
      ],
      request_environment: ["Production", "UAT", "Dev"],
      request_platform: ["Web", "Android", "iOS", "Backend/API", "Other"],
      request_priority: ["Low", "Medium", "High", "Critical"],
      request_region: ["UK", "UAE", "PK", "Other"],
      request_status: ["Open", "In Progress", "Blocked", "Resolved"],
      request_type: ["Support", "Bug", "New Feature", "Other"],
    },
  },
} as const
