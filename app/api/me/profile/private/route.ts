import { z } from "zod";

import { withApi } from "@/lib/server/api-response";
import {
  requireCommunityMutation,
  requireViewer,
} from "@/lib/server/auth/session";
import {
  EMPTY_CAMPUS_ADDRESS,
  EMPTY_PRIVATE_ADDRESS,
  EMPTY_SOCIAL_ACCOUNTS,
} from "@/lib/profile";
import {
  readPrivateProfileDetails,
  readPrivateProfilePayload,
  writePrivateProfilePayload,
} from "@/lib/server/private-profile-service";

const addressSchema = z.object({
  countryOrRegion: z.string().trim().max(40).default("中国"),
  province: z.string().trim().max(40).default(""),
  city: z.string().trim().max(40).default(""),
  district: z.string().trim().max(60).default(""),
  streetOrCommunity: z.string().trim().max(120).default(""),
  buildingOrDorm: z.string().trim().max(80).default(""),
  roomOrDoor: z.string().trim().max(60).default(""),
  note: z.string().trim().max(160).default(""),
});

const campusAddressSchema = z.object({
  campus: z.string().trim().max(60).default(""),
  dormitoryOrBuilding: z.string().trim().max(100).default(""),
  room: z.string().trim().max(60).default(""),
  detail: z.string().trim().max(160).default(""),
});

const socialAccountsSchema = z.object({
  douyin: z.string().trim().max(40).default(""),
  wechat: z.string().trim().max(40).default(""),
  qq: z.string().trim().regex(/^$|^\d{5,12}$/).default(""),
});

const patchSchema = z.object({
  address: addressSchema.nullable().optional(),
  campusAddress: campusAddressSchema.nullable().optional(),
  socialAccounts: socialAccountsSchema.nullable().optional(),
});

export async function GET() {
  return withApi(async () => {
    const viewer = await requireViewer();
    return readPrivateProfileDetails(viewer.user.id);
  });
}

export async function PATCH(request: Request) {
  return withApi(async () => {
    const viewer = await requireCommunityMutation("profile.private_update");
    const input = patchSchema.parse(await request.json());
    const current = await readPrivateProfilePayload(viewer.user.id);
    const legacyAddress =
      input.address === undefined
        ? current.payload.legacyAddress
        : input.address ?? EMPTY_PRIVATE_ADDRESS;
    const campusAddress =
      input.campusAddress === undefined
        ? current.payload.campusAddress
        : input.campusAddress ?? EMPTY_CAMPUS_ADDRESS;
    const socialAccounts =
      input.socialAccounts === undefined
        ? current.payload.socialAccounts
        : input.socialAccounts ?? EMPTY_SOCIAL_ACCOUNTS;

    return writePrivateProfilePayload(viewer.user.id, {
      version: 2,
      legacyAddress,
      campusAddress,
      socialAccounts,
    });
  });
}
