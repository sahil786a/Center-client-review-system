import { Enquiry } from "./modules/enquiries/model.js";
import { Activity } from "./modules/activity/model.js";
import { Notification } from "./modules/notifications/model.js";
import { PromptEvent } from "./modules/inventory/event.js";
import { ensureImportIndexes } from "./modules/imports/models.js";
import { Client } from "./modules/clients/model.js";
import { ensureAuthIndexes } from "./modules/auth/models.js";

export async function ensureIndexes() {
  await Promise.all([
    ensureAuthIndexes(), Client.createIndexes(), ensureImportIndexes(), PromptEvent.createIndexes(),
    Notification.createIndexes(), Activity.createIndexes(), Enquiry.createIndexes(),
  ]);
}
