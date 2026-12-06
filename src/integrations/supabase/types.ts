
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {
  
  "graphql_public": {
          Tables: {
            [_ in never]: never
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "graphql":
{ Args: { "extensions"?: Json,"operationName"?: string,"query"?: string,"variables"?: Json }; Returns: Json
                           }
          }
          Enums: {
            [_ in never]: never
          }
          CompositeTypes: {
            [_ in never]: never
          }
        },"public": {
          Tables: {
            "accounts": {
                  Row: {
                    "created_by": string,"due_day": number | null,"household_id": string,"id": string,"kind": string,"name": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_by"?: string,"due_day"?: number | null,"household_id": string,"id"?: string,"kind"?: string,"name": string
                  }
                  Update: {
                    "created_by"?: string,"due_day"?: number | null,"household_id"?: string,"id"?: string,"kind"?: string,"name"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "accounts_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "households"
      referencedColumns: ["id"]
    }
                  ]
                },"apartment_fund_entries": {
                  Row: {
                    "amount_cents": number,"apartment_id": string,"created_at": string,"created_by": string,"description": string,"entry_date": string,"household_id": string,"id": string,"kind": string,"owner_user_id": string,"purpose": string
                  }
                  ComputedFields: never
                  Insert: {
                    "amount_cents": number,"apartment_id": string,"created_at"?: string,"created_by"?: string,"description": string,"entry_date": string,"household_id": string,"id"?: string,"kind": string,"owner_user_id": string,"purpose"?: string
                  }
                  Update: {
                    "amount_cents"?: number,"apartment_id"?: string,"created_at"?: string,"created_by"?: string,"description"?: string,"entry_date"?: string,"household_id"?: string,"id"?: string,"kind"?: string,"owner_user_id"?: string,"purpose"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "apartment_fund_entries_apartment_fkey"
      columns: ["household_id","apartment_id"]
isOneToOne: false
      referencedRelation: "apartments"
      referencedColumns: ["household_id","id"]
    },{
      foreignKeyName: "apartment_fund_entries_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "households"
      referencedColumns: ["id"]
    }
                  ]
                },"apartments": {
                  Row: {
                    "archived_at": string | null,"created_at": string,"created_by": string,"household_id": string,"id": string,"name": string
                  }
                  ComputedFields: never
                  Insert: {
                    "archived_at"?: string | null,"created_at"?: string,"created_by"?: string,"household_id": string,"id"?: string,"name": string
                  }
                  Update: {
                    "archived_at"?: string | null,"created_at"?: string,"created_by"?: string,"household_id"?: string,"id"?: string,"name"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "apartments_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "households"
      referencedColumns: ["id"]
    }
                  ]
                },"audit_log": {
                  Row: {
                    "action": string,"at": string,"household_id": string | null,"id": string,"import_counts": Json | null,"row_id": string,"table_name": string,"user_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "action": string,"at"?: string,"household_id"?: string | null,"id"?: string,"import_counts"?: Json | null,"row_id": string,"table_name": string,"user_id"?: string | null
                  }
                  Update: {
                    "action"?: string,"at"?: string,"household_id"?: string | null,"id"?: string,"import_counts"?: Json | null,"row_id"?: string,"table_name"?: string,"user_id"?: string | null
                  }
                  Relationships: [
                    
                  ]
                },"card_monthly_payments": {
                  Row: {
                    "amount_cents": number,"card_id": string,"created_by": string,"household_id": string,"id": string,"month": string,"scope": string
                  }
                  ComputedFields: never
                  Insert: {
                    "amount_cents": number,"card_id": string,"created_by"?: string,"household_id": string,"id"?: string,"month": string,"scope"?: string
                  }
                  Update: {
                    "amount_cents"?: number,"card_id"?: string,"created_by"?: string,"household_id"?: string,"id"?: string,"month"?: string,"scope"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "card_monthly_payments_household_id_card_id_fkey"
      columns: ["household_id","card_id"]
isOneToOne: false
      referencedRelation: "cards"
      referencedColumns: ["household_id","id"]
    },{
      foreignKeyName: "card_monthly_payments_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "households"
      referencedColumns: ["id"]
    }
                  ]
                },"card_payment_plan": {
                  Row: {
                    "amount_cents": number,"created_by": string,"household_id": string,"id": string,"month": string,"scope": string
                  }
                  ComputedFields: never
                  Insert: {
                    "amount_cents": number,"created_by"?: string,"household_id": string,"id"?: string,"month": string,"scope"?: string
                  }
                  Update: {
                    "amount_cents"?: number,"created_by"?: string,"household_id"?: string,"id"?: string,"month"?: string,"scope"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "card_payment_plan_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "households"
      referencedColumns: ["id"]
    }
                  ]
                },"card_purchases": {
                  Row: {
                    "card_id": string | null,"category_id": string,"created_by": string,"description": string,"first_month": string,"household_id": string,"id": string,"installments": number,"scope": string,"total_cents": number
                  }
                  ComputedFields: never
                  Insert: {
                    "card_id"?: string | null,"category_id": string,"created_by"?: string,"description": string,"first_month": string,"household_id": string,"id"?: string,"installments"?: number,"scope"?: string,"total_cents": number
                  }
                  Update: {
                    "card_id"?: string | null,"category_id"?: string,"created_by"?: string,"description"?: string,"first_month"?: string,"household_id"?: string,"id"?: string,"installments"?: number,"scope"?: string,"total_cents"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "card_purchases_household_id_card_id_fkey"
      columns: ["household_id","card_id"]
isOneToOne: false
      referencedRelation: "cards"
      referencedColumns: ["household_id","id"]
    },{
      foreignKeyName: "card_purchases_household_id_category_id_fkey"
      columns: ["household_id","category_id"]
isOneToOne: false
      referencedRelation: "categories"
      referencedColumns: ["household_id","id"]
    },{
      foreignKeyName: "card_purchases_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "households"
      referencedColumns: ["id"]
    }
                  ]
                },"cards": {
                  Row: {
                    "closing_day": number | null,"created_by": string,"due_day": number,"household_id": string,"id": string,"name": string,"scope": string,"total_debt_cents": number
                  }
                  ComputedFields: never
                  Insert: {
                    "closing_day"?: number | null,"created_by"?: string,"due_day": number,"household_id": string,"id"?: string,"name": string,"scope"?: string,"total_debt_cents"?: number
                  }
                  Update: {
                    "closing_day"?: number | null,"created_by"?: string,"due_day"?: number,"household_id"?: string,"id"?: string,"name"?: string,"scope"?: string,"total_debt_cents"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "cards_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "households"
      referencedColumns: ["id"]
    }
                  ]
                },"categories": {
                  Row: {
                    "created_by": string,"household_id": string,"id": string,"kind": string,"monthly_cap_cents": number | null,"name": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_by"?: string,"household_id": string,"id"?: string,"kind"?: string,"monthly_cap_cents"?: number | null,"name": string
                  }
                  Update: {
                    "created_by"?: string,"household_id"?: string,"id"?: string,"kind"?: string,"monthly_cap_cents"?: number | null,"name"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "categories_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "households"
      referencedColumns: ["id"]
    }
                  ]
                },"financial_payments": {
                  Row: {
                    "amount_cents": number,"commitment_id": string | null,"created_by": string,"household_id": string,"id": string,"installment_no": number,"payment_date": string,"series_id": string | null,"transaction_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "amount_cents": number,"commitment_id"?: string | null,"created_by"?: string,"household_id": string,"id"?: string,"installment_no"?: number,"payment_date": string,"series_id"?: string | null,"transaction_id"?: string | null
                  }
                  Update: {
                    "amount_cents"?: number,"commitment_id"?: string | null,"created_by"?: string,"household_id"?: string,"id"?: string,"installment_no"?: number,"payment_date"?: string,"series_id"?: string | null,"transaction_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "financial_payments_commitment_id_fkey"
      columns: ["commitment_id"]
isOneToOne: false
      referencedRelation: "property_commitments"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "financial_payments_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "households"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "financial_payments_series_id_fkey"
      columns: ["series_id"]
isOneToOne: false
      referencedRelation: "property_series"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "financial_payments_transaction_id_fkey"
      columns: ["transaction_id"]
isOneToOne: false
      referencedRelation: "transactions"
      referencedColumns: ["id"]
    }
                  ]
                },"home_items": {
                  Row: {
                    "bought": boolean,"category": string,"created_at": string,"created_by": string,"estimated_cents": number,"have": boolean,"household_id": string,"id": string,"link": string | null,"name": string,"notes": string | null,"paid_cents": number | null,"priority": number,"quantity": number,"store": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "bought"?: boolean,"category"?: string,"created_at"?: string,"created_by"?: string,"estimated_cents"?: number,"have"?: boolean,"household_id": string,"id"?: string,"link"?: string | null,"name": string,"notes"?: string | null,"paid_cents"?: number | null,"priority"?: number,"quantity"?: number,"store"?: string | null
                  }
                  Update: {
                    "bought"?: boolean,"category"?: string,"created_at"?: string,"created_by"?: string,"estimated_cents"?: number,"have"?: boolean,"household_id"?: string,"id"?: string,"link"?: string | null,"name"?: string,"notes"?: string | null,"paid_cents"?: number | null,"priority"?: number,"quantity"?: number,"store"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "home_items_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "households"
      referencedColumns: ["id"]
    }
                  ]
                },"household_invites": {
                  Row: {
                    "accepted_at": string | null,"created_by": string,"email": string,"expires_at": string,"household_id": string,"id": string,"role": string,"token_hash": string
                  }
                  ComputedFields: never
                  Insert: {
                    "accepted_at"?: string | null,"created_by"?: string,"email": string,"expires_at"?: string,"household_id": string,"id"?: string,"role"?: string,"token_hash": string
                  }
                  Update: {
                    "accepted_at"?: string | null,"created_by"?: string,"email"?: string,"expires_at"?: string,"household_id"?: string,"id"?: string,"role"?: string,"token_hash"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "household_invites_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "households"
      referencedColumns: ["id"]
    }
                  ]
                },"household_members": {
                  Row: {
                    "household_id": string,"left_at": string | null,"role": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "household_id": string,"left_at"?: string | null,"role": string,"user_id": string
                  }
                  Update: {
                    "household_id"?: string,"left_at"?: string | null,"role"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "household_members_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "households"
      referencedColumns: ["id"]
    }
                  ]
                },"households": {
                  Row: {
                    "apartment_enabled": boolean,"created_by": string,"home_list_saved_cents": number,"house_enabled": boolean,"id": string,"name": string,"opening_balance_cents": number
                  }
                  ComputedFields: never
                  Insert: {
                    "apartment_enabled"?: boolean,"created_by"?: string,"home_list_saved_cents"?: number,"house_enabled"?: boolean,"id"?: string,"name": string,"opening_balance_cents"?: number
                  }
                  Update: {
                    "apartment_enabled"?: boolean,"created_by"?: string,"home_list_saved_cents"?: number,"house_enabled"?: boolean,"id"?: string,"name"?: string,"opening_balance_cents"?: number
                  }
                  Relationships: [
                    
                  ]
                },"investment_entries": {
                  Row: {
                    "amount_cents": number,"created_at": string,"created_by": string,"description": string,"entry_date": string,"household_id": string,"id": string,"kind": string,"project_id": string,"transaction_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "amount_cents": number,"created_at"?: string,"created_by"?: string,"description"?: string,"entry_date": string,"household_id": string,"id"?: string,"kind": string,"project_id": string,"transaction_id"?: string | null
                  }
                  Update: {
                    "amount_cents"?: number,"created_at"?: string,"created_by"?: string,"description"?: string,"entry_date"?: string,"household_id"?: string,"id"?: string,"kind"?: string,"project_id"?: string,"transaction_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "investment_entries_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "households"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "investment_entries_project_id_household_id_fkey"
      columns: ["project_id","household_id"]
isOneToOne: false
      referencedRelation: "investment_projects"
      referencedColumns: ["id","household_id"]
    },{
      foreignKeyName: "investment_entries_transaction_id_fkey"
      columns: ["transaction_id"]
isOneToOne: true
      referencedRelation: "transactions"
      referencedColumns: ["id"]
    }
                  ]
                },"investment_projects": {
                  Row: {
                    "created_at": string,"created_by": string,"household_id": string,"id": string,"institution": string | null,"is_emergency_reserve": boolean,"kind": string,"liquidity": string,"liquidity_days": number | null,"maturity_date": string | null,"monthly_contribution_cents": number,"name": string,"product": string | null,"rate_type": string,"rate_value": number | null,"reserve_expense_cents": number | null,"reserve_months": number,"target_cents": number,"target_date": string | null,"tax_exempt": boolean
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by"?: string,"household_id": string,"id"?: string,"institution"?: string | null,"is_emergency_reserve"?: boolean,"kind": string,"liquidity"?: string,"liquidity_days"?: number | null,"maturity_date"?: string | null,"monthly_contribution_cents"?: number,"name": string,"product"?: string | null,"rate_type"?: string,"rate_value"?: number | null,"reserve_expense_cents"?: number | null,"reserve_months"?: number,"target_cents"?: number,"target_date"?: string | null,"tax_exempt"?: boolean
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string,"household_id"?: string,"id"?: string,"institution"?: string | null,"is_emergency_reserve"?: boolean,"kind"?: string,"liquidity"?: string,"liquidity_days"?: number | null,"maturity_date"?: string | null,"monthly_contribution_cents"?: number,"name"?: string,"product"?: string | null,"rate_type"?: string,"rate_value"?: number | null,"reserve_expense_cents"?: number | null,"reserve_months"?: number,"target_cents"?: number,"target_date"?: string | null,"tax_exempt"?: boolean
                  }
                  Relationships: [
                    {
      foreignKeyName: "investment_projects_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "households"
      referencedColumns: ["id"]
    }
                  ]
                },"market_rates": {
                  Row: {
                    "cdi_annual": number | null,"ipca_annual": number | null,"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "cdi_annual"?: number | null,"ipca_annual"?: number | null,"updated_at"?: string,"user_id"?: string
                  }
                  Update: {
                    "cdi_annual"?: number | null,"ipca_annual"?: number | null,"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    
                  ]
                },"plans": {
                  Row: {
                    "amount_cents": number,"category_id": string,"created_by": string,"cut_candidate": boolean,"cut_decision": boolean,"cut_type": string | null,"end_month": string | null,"household_id": string,"id": string,"name": string,"owner_user_id": string,"payment_method": string,"qty": number | null,"scope": string,"start_month": string
                  }
                  ComputedFields: never
                  Insert: {
                    "amount_cents": number,"category_id": string,"created_by"?: string,"cut_candidate"?: boolean,"cut_decision"?: boolean,"cut_type"?: string | null,"end_month"?: string | null,"household_id": string,"id"?: string,"name": string,"owner_user_id"?: string,"payment_method"?: string,"qty"?: number | null,"scope"?: string,"start_month": string
                  }
                  Update: {
                    "amount_cents"?: number,"category_id"?: string,"created_by"?: string,"cut_candidate"?: boolean,"cut_decision"?: boolean,"cut_type"?: string | null,"end_month"?: string | null,"household_id"?: string,"id"?: string,"name"?: string,"owner_user_id"?: string,"payment_method"?: string,"qty"?: number | null,"scope"?: string,"start_month"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "plans_household_id_category_id_fkey"
      columns: ["household_id","category_id"]
isOneToOne: false
      referencedRelation: "categories"
      referencedColumns: ["household_id","id"]
    },{
      foreignKeyName: "plans_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "households"
      referencedColumns: ["id"]
    }
                  ]
                },"profiles": {
                  Row: {
                    "avatar_url": string | null,"created_at": string,"email": string,"full_name": string,"id": string,"pronoun": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "avatar_url"?: string | null,"created_at"?: string,"email"?: string,"full_name"?: string,"id": string,"pronoun"?: string,"updated_at"?: string
                  }
                  Update: {
                    "avatar_url"?: string | null,"created_at"?: string,"email"?: string,"full_name"?: string,"id"?: string,"pronoun"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    
                  ]
                },"property_commitments": {
                  Row: {
                    "amount_cents": number,"apartment_id": string,"counts_in_goal": boolean,"created_by": string,"household_id": string,"id": string,"kind": string,"name": string,"original_date": string,"paid": boolean,"scenario_date": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "amount_cents": number,"apartment_id": string,"counts_in_goal"?: boolean,"created_by"?: string,"household_id": string,"id"?: string,"kind": string,"name": string,"original_date": string,"paid"?: boolean,"scenario_date"?: string | null
                  }
                  Update: {
                    "amount_cents"?: number,"apartment_id"?: string,"counts_in_goal"?: boolean,"created_by"?: string,"household_id"?: string,"id"?: string,"kind"?: string,"name"?: string,"original_date"?: string,"paid"?: boolean,"scenario_date"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "property_commitments_apartment_fkey"
      columns: ["household_id","apartment_id"]
isOneToOne: false
      referencedRelation: "apartments"
      referencedColumns: ["household_id","id"]
    },{
      foreignKeyName: "property_commitments_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "households"
      referencedColumns: ["id"]
    }
                  ]
                },"property_plan": {
                  Row: {
                    "apartment_id": string,"assumptions": NonNullable<Json>,"count_card_payments": boolean,"count_other_cards": boolean,"created_by": string,"household_id": string,"manual_variable_cents": number,"plan_start_month": string | null,"saved_today_cents": number,"scenario": string
                  }
                  ComputedFields: never
                  Insert: {
                    "apartment_id": string,"assumptions"?: NonNullable<Json>,"count_card_payments"?: boolean,"count_other_cards"?: boolean,"created_by"?: string,"household_id": string,"manual_variable_cents"?: number,"plan_start_month"?: string | null,"saved_today_cents"?: number,"scenario"?: string
                  }
                  Update: {
                    "apartment_id"?: string,"assumptions"?: NonNullable<Json>,"count_card_payments"?: boolean,"count_other_cards"?: boolean,"created_by"?: string,"household_id"?: string,"manual_variable_cents"?: number,"plan_start_month"?: string | null,"saved_today_cents"?: number,"scenario"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "property_plan_apartment_fkey"
      columns: ["household_id","apartment_id"]
isOneToOne: false
      referencedRelation: "apartments"
      referencedColumns: ["household_id","id"]
    },{
      foreignKeyName: "property_plan_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "households"
      referencedColumns: ["id"]
    }
                  ]
                },"property_series": {
                  Row: {
                    "apartment_id": string,"corrected": boolean,"counts_in_goal": boolean,"created_by": string,"household_id": string,"id": string,"kind": string,"monthly_cents": number,"name": string,"paid": boolean,"qty": number,"start_original": string,"start_scenario": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "apartment_id": string,"corrected"?: boolean,"counts_in_goal"?: boolean,"created_by"?: string,"household_id": string,"id"?: string,"kind": string,"monthly_cents": number,"name": string,"paid"?: boolean,"qty": number,"start_original": string,"start_scenario"?: string | null
                  }
                  Update: {
                    "apartment_id"?: string,"corrected"?: boolean,"counts_in_goal"?: boolean,"created_by"?: string,"household_id"?: string,"id"?: string,"kind"?: string,"monthly_cents"?: number,"name"?: string,"paid"?: boolean,"qty"?: number,"start_original"?: string,"start_scenario"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "property_series_apartment_fkey"
      columns: ["household_id","apartment_id"]
isOneToOne: false
      referencedRelation: "apartments"
      referencedColumns: ["household_id","id"]
    },{
      foreignKeyName: "property_series_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "households"
      referencedColumns: ["id"]
    }
                  ]
                },"property_series_payments": {
                  Row: {
                    "apartment_id": string,"created_by": string,"household_id": string,"month": string,"paid": boolean,"series_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "apartment_id": string,"created_by"?: string,"household_id": string,"month": string,"paid"?: boolean,"series_id": string
                  }
                  Update: {
                    "apartment_id"?: string,"created_by"?: string,"household_id"?: string,"month"?: string,"paid"?: boolean,"series_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "property_series_payments_apartment_fkey"
      columns: ["household_id","apartment_id"]
isOneToOne: false
      referencedRelation: "apartments"
      referencedColumns: ["household_id","id"]
    },{
      foreignKeyName: "property_series_payments_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "households"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "property_series_payments_series_apartment_fkey"
      columns: ["series_id","apartment_id"]
isOneToOne: false
      referencedRelation: "property_series"
      referencedColumns: ["id","apartment_id"]
    },{
      foreignKeyName: "property_series_payments_series_fkey"
      columns: ["household_id","series_id"]
isOneToOne: false
      referencedRelation: "property_series"
      referencedColumns: ["household_id","id"]
    }
                  ]
                },"recurring_incomes": {
                  Row: {
                    "amount_cents": number,"category_id": string,"created_at": string,"created_by": string,"description": string,"end_month": string | null,"household_id": string,"id": string,"paid_by_user_id": string,"scope": string,"start_month": string
                  }
                  ComputedFields: never
                  Insert: {
                    "amount_cents": number,"category_id": string,"created_at"?: string,"created_by"?: string,"description": string,"end_month"?: string | null,"household_id": string,"id"?: string,"paid_by_user_id": string,"scope": string,"start_month": string
                  }
                  Update: {
                    "amount_cents"?: number,"category_id"?: string,"created_at"?: string,"created_by"?: string,"description"?: string,"end_month"?: string | null,"household_id"?: string,"id"?: string,"paid_by_user_id"?: string,"scope"?: string,"start_month"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "recurring_incomes_category_fkey"
      columns: ["household_id","category_id"]
isOneToOne: false
      referencedRelation: "categories"
      referencedColumns: ["household_id","id"]
    },{
      foreignKeyName: "recurring_incomes_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "households"
      referencedColumns: ["id"]
    }
                  ]
                },"transactions": {
                  Row: {
                    "account_id": string | null,"amount_cents": number,"card_id": string | null,"category_id": string,"created_by": string,"date": string,"description": string,"household_id": string,"id": string,"installment_no": number,"installment_total": number,"nature": string,"paid_by_user_id": string,"plan_id": string | null,"recurring_income_id": string | null,"scope": string
                  }
                  ComputedFields: never
                  Insert: {
                    "account_id"?: string | null,"amount_cents": number,"card_id"?: string | null,"category_id": string,"created_by"?: string,"date": string,"description": string,"household_id": string,"id"?: string,"installment_no"?: number,"installment_total"?: number,"nature"?: string,"paid_by_user_id"?: string,"plan_id"?: string | null,"recurring_income_id"?: string | null,"scope"?: string
                  }
                  Update: {
                    "account_id"?: string | null,"amount_cents"?: number,"card_id"?: string | null,"category_id"?: string,"created_by"?: string,"date"?: string,"description"?: string,"household_id"?: string,"id"?: string,"installment_no"?: number,"installment_total"?: number,"nature"?: string,"paid_by_user_id"?: string,"plan_id"?: string | null,"recurring_income_id"?: string | null,"scope"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "transactions_household_id_account_id_fkey"
      columns: ["household_id","account_id"]
isOneToOne: false
      referencedRelation: "accounts"
      referencedColumns: ["household_id","id"]
    },{
      foreignKeyName: "transactions_household_id_card_id_fkey"
      columns: ["household_id","card_id"]
isOneToOne: false
      referencedRelation: "cards"
      referencedColumns: ["household_id","id"]
    },{
      foreignKeyName: "transactions_household_id_category_id_fkey"
      columns: ["household_id","category_id"]
isOneToOne: false
      referencedRelation: "categories"
      referencedColumns: ["household_id","id"]
    },{
      foreignKeyName: "transactions_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "households"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "transactions_household_id_paid_by_user_id_fkey"
      columns: ["household_id","paid_by_user_id"]
isOneToOne: false
      referencedRelation: "household_members"
      referencedColumns: ["household_id","user_id"]
    },{
      foreignKeyName: "transactions_household_id_plan_id_fkey"
      columns: ["household_id","plan_id"]
isOneToOne: false
      referencedRelation: "plans"
      referencedColumns: ["household_id","id"]
    },{
      foreignKeyName: "transactions_recurring_income_fkey"
      columns: ["household_id","recurring_income_id"]
isOneToOne: false
      referencedRelation: "recurring_incomes"
      referencedColumns: ["household_id","id"]
    }
                  ]
                },"works_progress": {
                  Row: {
                    "apartment_id": string,"created_by": string,"estimated_pct": number,"household_id": string,"measured_pct": number | null,"month": string
                  }
                  ComputedFields: never
                  Insert: {
                    "apartment_id": string,"created_by"?: string,"estimated_pct": number,"household_id": string,"measured_pct"?: number | null,"month": string
                  }
                  Update: {
                    "apartment_id"?: string,"created_by"?: string,"estimated_pct"?: number,"household_id"?: string,"measured_pct"?: number | null,"month"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "works_progress_apartment_fkey"
      columns: ["household_id","apartment_id"]
isOneToOne: false
      referencedRelation: "apartments"
      referencedColumns: ["household_id","id"]
    },{
      foreignKeyName: "works_progress_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "households"
      referencedColumns: ["id"]
    }
                  ]
                }
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "_end_membership":
{ Args: { "h": string,"person": string }; Returns: undefined
                           },
"_household_revision":
{ Args: { "h": string }; Returns: string
                           },
"accept_invite":
{ Args: { "token": string }; Returns: string
                           },
"backup_spec_v1":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"backup_spec_v2":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"create_entry":
{ Args: { "entry_account"?: string,"entry_amount_cents": number,"entry_card"?: string,"entry_category": string,"entry_date": string,"entry_description": string,"entry_id": string,"entry_installments"?: number,"entry_nature": string,"entry_paid_by": string,"entry_scope": string }; Returns: string
                           },
"create_household":
{ Args: { "house_name": string }; Returns: string
                           },
"create_income":
{ Args: { "amount": number,"category_name": string,"entry_date": string,"entry_description": string,"entry_id": string,"entry_scope": string,"h": string,"make_recurring"?: boolean,"recurring_end"?: string }; Returns: string
                           },
"create_invite":
{ Args: { "h": string,"recipient": string }; Returns: string
                           },
"create_invite_code":
{ Args: { "h": string }; Returns: string
                           },
"create_personal_workspace":
{ Args: { "investment_kind"?: string,"investment_name"?: string,"space_name": string,"with_apartment"?: boolean,"with_house"?: boolean }; Returns: string
                           },
"delete_apartment":
{ Args: { "apartment_id_input": string }; Returns: boolean
                           },
"delete_financial_plan":
{ Args: { "plan_id_input": string }; Returns: string
                           },
"edit_financial_plan":
{ Args: { "plan_amount": number,"plan_category": string,"plan_id_input": string,"plan_name": string,"plan_qty"?: number,"plan_start"?: string }; Returns: boolean
                           },
"household_backup_revision":
{ Args: { "h": string }; Returns: string
                           },
"import_household_backup":
{ Args: { "confirmation"?: string,"expected_revision": string,"h": string,"payload": Json }; Returns: Json
                           },
"import_household_backup_core":
{ Args: { "confirmation"?: string,"expected_revision": string,"h": string,"payload": Json }; Returns: Json
                           },
"is_active_member":
{ Args: { "h": string,"person": string }; Returns: boolean
                           },
"is_household_member":
{ Args: { "h": string,"person": string }; Returns: boolean
                           },
"is_member":
{ Args: { "h": string }; Returns: boolean
                           },
"is_owner":
{ Args: { "h": string }; Returns: boolean
                           },
"leave_household":
{ Args: { "h": string }; Returns: boolean
                           },
"link_recurring_income_entries":
{ Args: { "h": string }; Returns: number
                           },
"month_with_day":
{ Args: { "d": number,"m": string }; Returns: string
                           },
"read_household_backup":
{ Args: { "h": string }; Returns: Json
                           },
"record_investment_entry":
{ Args: { "also_personal"?: boolean,"amount": number,"entry_date": string,"entry_description"?: string,"entry_id": string,"entry_kind": string,"project": string }; Returns: string
                           },
"remove_member":
{ Args: { "h": string,"member": string }; Returns: boolean
                           },
"save_contract":
{ Args: { "apt": string,"contract": Json,"discount": number,"h": string,"items": Json,"saved_today": number }; Returns: Json
                           },
"scope_person_ok":
{ Args: { "creator": string,"h": string,"person": string,"row_scope": string }; Returns: boolean
                           },
"session_assurance_ok":
{ Args: Record<PropertyKey, never>; Returns: boolean
                           },
"set_entry_due_day":
{ Args: { "due_day": number,"entry_id": string,"whole_series"?: boolean }; Returns: number
                           },
"set_market_rates":
{ Args: { "cdi"?: number,"ipca"?: number }; Returns: string
                           },
"transfer_ownership":
{ Args: { "h": string,"member": string }; Returns: boolean
                           },
"validate_backup_json":
{ Args: { "s": Json,"v": Json }; Returns: boolean
                           }
          }
          Enums: {
            [_ in never]: never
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
  "graphql_public": {
          Enums: {
            
          }
        },"public": {
          Enums: {
            
          }
        }
} as const
