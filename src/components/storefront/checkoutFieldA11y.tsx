// checkoutFieldA11y — L3 (Stage 2): ONE shared contract for every
// storefront checkout form (standard TenantLiveStore, demo
// CartCheckoutSheet, CodQuickOrder, SpecialCommerce drawers,
// Inferno/Monolith, and the 19 paradigm-custom COD forms) so the
// copies cannot diverge again:
//
//   label htmlFor + input id + name, autocomplete
//   (name / tel / street-address / off), type + inputMode + dir
//   (tel: inputMode=tel dir=ltr), required, min/max length,
//   >=16px computed font (checkoutFieldA11y.css), and
//   aria-invalid + aria-describedby -> Arabic field error shown
//   when invalid. Forms are noValidate and validate on
//   submit + blur through this hook (native bubbles would hide
//   the describedby error text from assistive tech).
//
// Exact Stage 2 L3 bounds: name 2-80, phone maxLength 20
// (digit validation 11-15), address 5-240, notes 0-300,
// promo maxLength 32.
// Extra paradigm fields: area (Diya district) 2-80 optional-off,
// childName (Numo gift card) 0-80 optional-off.

import React, { useId, useState } from 'react';
import './checkoutFieldA11y.css';
import { useStoreLanguage } from './storeLanguage';

export type CheckoutFieldKind =
  | 'name'
  | 'phone'
  | 'address'
  | 'notes'
  | 'area'
  | 'childName'
  | 'promo';

export type CheckoutFieldErrors = Partial<Record<CheckoutFieldKind, string>>;

export interface CheckoutFieldValues {
  name?: string;
  phone?: string;
  address?: string;
  notes?: string;
  area?: string;
  childName?: string;
  promo?: string;
}

interface FieldSpec {
  /** name attribute (autofill + form semantics). */
  fieldName: string;
  type: 'text' | 'tel';
  autoComplete: string;
  inputMode: 'text' | 'tel';
  dir?: 'ltr';
  required: boolean;
  minLength: number;
  maxLength: number;
  errorAr: string;
  errorEn: string;
}

export const CHECKOUT_FIELD_SPECS: Record<CheckoutFieldKind, FieldSpec> = {
  name: {
    fieldName: 'customer-name',
    type: 'text',
    autoComplete: 'name',
    inputMode: 'text',
    required: true,
    minLength: 2,
    maxLength: 80,
    errorAr: 'اكتب الاسم بالكامل (حرفين على الأقل)',
    errorEn: 'Enter your full name (at least 2 characters)',
  },
  phone: {
    fieldName: 'customer-phone',
    type: 'tel',
    autoComplete: 'tel',
    inputMode: 'tel',
    dir: 'ltr',
    required: true,
    minLength: 11,
    maxLength: 20,
    errorAr: 'اكتب رقم موبايل صحيح من 11 إلى 15 رقم',
    errorEn: 'Enter a valid mobile number (11 to 15 digits)',
  },
  address: {
    fieldName: 'customer-address',
    type: 'text',
    autoComplete: 'street-address',
    inputMode: 'text',
    required: true,
    minLength: 5,
    maxLength: 240,
    errorAr: 'اكتب العنوان بالتفصيل (5 حروف على الأقل)',
    errorEn: 'Enter your full address (at least 5 characters)',
  },
  notes: {
    fieldName: 'order-notes',
    type: 'text',
    autoComplete: 'off',
    inputMode: 'text',
    required: false,
    minLength: 0,
    maxLength: 300,
    errorAr: 'الملاحظات طويلة زيادة — 300 حرف كحد أقصى',
    errorEn: 'Notes are too long — 300 characters maximum',
  },
  area: {
    fieldName: 'customer-area',
    type: 'text',
    autoComplete: 'off',
    inputMode: 'text',
    required: true,
    minLength: 2,
    maxLength: 80,
    errorAr: 'ادخل اسم المنطقة / الحي',
    errorEn: 'Enter your area / district',
  },
  childName: {
    fieldName: 'gift-child-name',
    type: 'text',
    autoComplete: 'off',
    inputMode: 'text',
    required: false,
    minLength: 0,
    maxLength: 80,
    errorAr: 'اسم الطفل طويل زيادة — 80 حرف كحد أقصى',
    errorEn: 'Child name is too long — 80 characters maximum',
  },
  promo: {
    fieldName: 'promo-code',
    type: 'text',
    autoComplete: 'off',
    inputMode: 'text',
    dir: 'ltr',
    required: false,
    minLength: 0,
    maxLength: 32,
    errorAr: 'كود الخصم طويل زيادة — 32 حرف كحد أقصى',
    errorEn: 'Promo code is too long — 32 characters maximum',
  },
};

/** Validate one field value; returns the error text or undefined. */
export function validateCheckoutField(
  kind: CheckoutFieldKind,
  raw: string,
  opts?: { lang?: 'ar' | 'en'; required?: boolean },
): string | undefined {
  const spec = CHECKOUT_FIELD_SPECS[kind];
  const value = (raw ?? '').trim();
  const required = opts?.required ?? spec.required;
  const error = opts?.lang === 'en' ? spec.errorEn : spec.errorAr;
  if (!value) return required ? error : undefined;
  if (kind === 'phone') {
    // 11-15 digits, tolerating +, spaces and dashes as typed.
    const digits = value.replace(/[\s-]/g, '');
    if (!/^\+?\d{11,15}$/.test(digits)) return error;
    return undefined;
  }
  if (value.length < spec.minLength || value.length > spec.maxLength) {
    return error;
  }
  return undefined;
}

/** Validate a whole checkout form's fields at once (submit). */
export function validateCheckoutFields(
  values: CheckoutFieldValues,
  opts?: {
    lang?: 'ar' | 'en';
    /** Per-field required overrides (e.g. demo-sheet address). */
    required?: Partial<Record<CheckoutFieldKind, boolean>>;
  },
): CheckoutFieldErrors {
  const errors: CheckoutFieldErrors = {};
  (Object.keys(values) as CheckoutFieldKind[]).forEach((kind) => {
    const err = validateCheckoutField(kind, values[kind] ?? '', {
      lang: opts?.lang,
      required: opts?.required?.[kind],
    });
    if (err) errors[kind] = err;
  });
  return errors;
}

export interface CheckoutA11y {
  /** Unique id prefix for this form instance. */
  uid: string;
  fieldErrors: CheckoutFieldErrors;
  setFieldErrors: React.Dispatch<React.SetStateAction<CheckoutFieldErrors>>;
  fieldId: (kind: CheckoutFieldKind | 'governorate') => string;
  errorId: (kind: CheckoutFieldKind) => string;
  /** Spread onto the wrapping <label>. */
  labelProps: (kind: CheckoutFieldKind | 'governorate') => { htmlFor: string };
  /**
   * Spread onto the <input>/<textarea>. Pass errorOverride when the
   * host form keeps its own error state (Meter/Port/Nawah/Diya/
   * Rashfa) so aria-invalid/describedby track that state instead.
   */
  fieldProps: (
    kind: CheckoutFieldKind,
    errorOverride?: string | undefined,
    opts?: { lang?: 'ar' | 'en'; required?: boolean; textarea?: boolean },
  ) => Record<string, unknown>;
  /** Render under the input, inside its label. */
  errorEl: (
    kind: CheckoutFieldKind,
    className?: string,
    errorOverride?: string | undefined,
  ) => React.ReactNode;
  /** Submit-time validation; true when the form may proceed. */
  validate: (
    values: CheckoutFieldValues,
    opts?: {
      lang?: 'ar' | 'en';
      required?: Partial<Record<CheckoutFieldKind, boolean>>;
    },
  ) => boolean;
  validateField: (
    kind: CheckoutFieldKind,
    value: string,
    opts?: { lang?: 'ar' | 'en'; required?: boolean },
  ) => string | undefined;
}

export function useCheckoutA11y(): CheckoutA11y {
  // L1: field errors follow the STORE language by default (explicit
  // opts.lang at a call site still wins) — callers that never passed
  // lang showed Arabic errors inside English stores.
  const { lang: storeLang } = useStoreLanguage();
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '');
  const [fieldErrors, setFieldErrors] = useState<CheckoutFieldErrors>({});

  const fieldId = (kind: CheckoutFieldKind | 'governorate') =>
    `checkout-${uid}-${kind}`;
  const errorId = (kind: CheckoutFieldKind) => `${fieldId(kind)}-error`;

  const validateField: CheckoutA11y['validateField'] = (kind, value, opts) => {
    const err = validateCheckoutField(kind, value, { lang: storeLang, ...opts });
    setFieldErrors((prev) =>
      prev[kind] === err ? prev : { ...prev, [kind]: err },
    );
    return err;
  };

  const validate: CheckoutA11y['validate'] = (values, opts) => {
    const errors = validateCheckoutFields(values, { lang: storeLang, ...opts });
    setFieldErrors(errors);
    return Object.keys(errors).length === 0;
  };

  const fieldProps: CheckoutA11y['fieldProps'] = (kind, errorOverride, opts) => {
    const spec = CHECKOUT_FIELD_SPECS[kind];
    const error = errorOverride !== undefined ? errorOverride : fieldErrors[kind];
    return {
      id: fieldId(kind),
      name: spec.fieldName,
      ...(opts?.textarea ? {} : { type: spec.type }),
      autoComplete: spec.autoComplete,
      inputMode: spec.inputMode,
      ...(spec.dir ? { dir: spec.dir } : {}),
      required: opts?.required ?? spec.required,
      minLength: spec.minLength,
      maxLength: spec.maxLength,
      'data-checkout-field': kind,
      'aria-invalid': error ? true : undefined,
      'aria-describedby': error ? errorId(kind) : undefined,
      onBlur: (e: React.FocusEvent<HTMLInputElement | HTMLTextAreaElement>) =>
        validateField(kind, e.target.value, { lang: storeLang, ...opts }),
      onInput: () =>
        setFieldErrors((prev) =>
          prev[kind] ? { ...prev, [kind]: undefined } : prev,
        ),
    };
  };

  const errorEl: CheckoutA11y['errorEl'] = (kind, className, errorOverride) => {
    const error = errorOverride !== undefined ? errorOverride : fieldErrors[kind];
    if (!error) return null;
    return (
      <span
        id={errorId(kind)}
        role="alert"
        className={
          className ??
          'mt-1 block text-xs font-black text-red-600 dark:text-red-400'
        }
      >
        {error}
      </span>
    );
  };

  return {
    uid,
    fieldErrors,
    setFieldErrors,
    fieldId,
    errorId,
    labelProps: (kind) => ({ htmlFor: fieldId(kind) }),
    fieldProps,
    errorEl,
    validate,
    validateField,
  };
}
