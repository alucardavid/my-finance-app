export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type AccountType = 'bank' | 'credit' | 'cash' | 'other'
export type TransactionType = 'income' | 'expense'
export type TransactionSubtype = 'fixed' | 'variable' | null
export type TransactionStatus = 'paid' | 'pending'
export type CategoryType = 'income' | 'expense'

export interface Database {
  public: {
    Tables: {
      fin_accounts: {
        Row: {
          id: string
          auth_uid: string
          name: string
          type: AccountType
          initial_value: number
          active: boolean
          created_at: string
          updated_at: string | null
        }
        Insert: {
          id?: string
          auth_uid: string
          name: string
          type: AccountType
          initial_value: number
          active?: boolean
          created_at?: string
          updated_at?: string | null
        }
        Update: {
          id?: string
          auth_uid?: string
          name?: string
          type?: AccountType
          initial_value?: number
          active?: boolean
          created_at?: string
          updated_at?: string | null
        }
        Relationships: []
      }
      fin_payment_methods: {
        Row: {
          id: string
          auth_uid: string
          account_id: string
          name: string
          active: boolean
          created_at: string
          updated_at: string | null
        }
        Insert: {
          id?: string
          auth_uid: string
          account_id: string
          name: string
          active?: boolean
          created_at?: string
          updated_at?: string | null
        }
        Update: {
          id?: string
          auth_uid?: string
          account_id?: string
          name?: string
          active?: boolean
          created_at?: string
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "fin_payment_methods_account_id_fkey"
            columns: ["account_id"]
            isOneToOne: false
            referencedRelation: "fin_accounts"
            referencedColumns: ["id"]
          }
        ]
      }
      fin_categories: {
        Row: {
          id: string
          auth_uid: string
          name: string
          type: CategoryType
          color: string | null
          show: boolean
          created_at: string
          updated_at: string | null
        }
        Insert: {
          id?: string
          auth_uid: string
          name: string
          type: CategoryType
          color?: string | null
          show?: boolean
          created_at?: string
          updated_at?: string | null
        }
        Update: {
          id?: string
          auth_uid?: string
          name?: string
          type?: CategoryType
          color?: string | null
          show?: boolean
          created_at?: string
          updated_at?: string | null
        }
        Relationships: []
      }
      fin_transactions: {
        Row: {
          id: string
          auth_uid: string
          date: string
          description: string
          amount: number
          type: TransactionType
          subtype: TransactionSubtype
          status: TransactionStatus
          place: string | null
          category_id: string | null
          payment_method_id: string | null
          total_plots: number | null
          current_plot: number | null
          due_date: string | null
          source: string | null
          created_at: string
          updated_at: string | null
        }
        Insert: {
          id?: string
          auth_uid: string
          date: string
          description: string
          amount: number
          type: TransactionType
          subtype?: TransactionSubtype
          status?: TransactionStatus
          place?: string | null
          category_id?: string | null
          payment_method_id?: string | null
          total_plots?: number | null
          current_plot?: number | null
          due_date?: string | null
          source?: string | null
          created_at?: string
          updated_at?: string | null
        }
        Update: {
          id?: string
          auth_uid?: string
          date?: string
          description?: string
          amount?: number
          type?: TransactionType
          subtype?: TransactionSubtype
          status?: TransactionStatus
          place?: string | null
          category_id?: string | null
          payment_method_id?: string | null
          total_plots?: number | null
          current_plot?: number | null
          due_date?: string | null
          source?: string | null
          created_at?: string
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "fin_transactions_category_id_fkey"
            columns: ["category_id"]
            isOneToOne: false
            referencedRelation: "fin_categories"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fin_transactions_payment_method_id_fkey"
            columns: ["payment_method_id"]
            isOneToOne: false
            referencedRelation: "fin_payment_methods"
            referencedColumns: ["id"]
          }
        ]
      }
      fin_budgets: {
        Row: {
          id: string
          auth_uid: string
          category_id: string
          month: number
          year: number
          amount_limit: number
          created_at: string
          updated_at: string | null
        }
        Insert: {
          id?: string
          auth_uid: string
          category_id: string
          month: number
          year: number
          amount_limit: number
          created_at?: string
          updated_at?: string | null
        }
        Update: {
          id?: string
          auth_uid?: string
          category_id?: string
          month?: number
          year?: number
          amount_limit?: number
          created_at?: string
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "fin_budgets_category_id_fkey"
            columns: ["category_id"]
            isOneToOne: false
            referencedRelation: "fin_categories"
            referencedColumns: ["id"]
          }
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      [_ in never]: never
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

// Convenience row types
export type Account = Database['public']['Tables']['fin_accounts']['Row']
export type PaymentMethod = Database['public']['Tables']['fin_payment_methods']['Row']
export type Category = Database['public']['Tables']['fin_categories']['Row']
export type Transaction = Database['public']['Tables']['fin_transactions']['Row']
export type Budget = Database['public']['Tables']['fin_budgets']['Row']

export type PaymentMethodWithAccount = PaymentMethod & { fin_accounts: Account }
export type TransactionWithRefs = Transaction & {
  fin_categories: Category | null
  fin_payment_methods: (PaymentMethod & { fin_accounts: Account }) | null
}
