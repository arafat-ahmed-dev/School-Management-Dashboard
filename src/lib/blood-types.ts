import { z } from "zod";

export const BLOOD_TYPES = [
  "A_POSITIVE",
  "A_NEGATIVE",
  "B_POSITIVE",
  "B_NEGATIVE",
  "AB_POSITIVE",
  "AB_NEGATIVE",
  "O_POSITIVE",
  "O_NEGATIVE",
] as const;

export type BloodType = (typeof BLOOD_TYPES)[number];

export const BLOOD_TYPE_LABELS: Record<BloodType, string> = {
  A_POSITIVE: "A+",
  A_NEGATIVE: "A-",
  B_POSITIVE: "B+",
  B_NEGATIVE: "B-",
  AB_POSITIVE: "AB+",
  AB_NEGATIVE: "AB-",
  O_POSITIVE: "O+",
  O_NEGATIVE: "O-",
};

export const bloodTypeSchema = z.enum(BLOOD_TYPES, {
  required_error: "Blood Type is required!",
  invalid_type_error: "Select a valid blood type.",
});

export function formatBloodType(bloodType: BloodType | null | undefined): string {
  return bloodType ? BLOOD_TYPE_LABELS[bloodType] : "Unknown";
}
