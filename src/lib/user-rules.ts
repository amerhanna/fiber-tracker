export const ADMIN_USERNAME = "admin";
export const MIN_PASSWORD_LENGTH = 4;
export const MAX_PASSWORD_LENGTH = 128;

export function isAdminUsername(username: string): boolean {
  return username.trim().toLowerCase() === ADMIN_USERNAME;
}

export function validateUserCreation(params: {
  actorUsername: string;
  targetUsername: string;
}): string | null {
  if (!isAdminUsername(params.actorUsername)) {
    return "Only the admin user can create users.";
  }
  if (isAdminUsername(params.targetUsername)) {
    return "The username 'admin' is reserved.";
  }
  return null;
}

export function validateAdminUserUpdate(params: {
  actorUsername: string;
  targetUsername: string;
  nextUsername?: string;
}): string | null {
  if (!isAdminUsername(params.actorUsername)) {
    return "Only the admin user can edit users or reset passwords.";
  }
  if (
    params.nextUsername !== undefined &&
    isAdminUsername(params.targetUsername) &&
    !isAdminUsername(params.nextUsername)
  ) {
    return "The admin username cannot be changed.";
  }
  if (
    params.nextUsername !== undefined &&
    !isAdminUsername(params.targetUsername) &&
    isAdminUsername(params.nextUsername)
  ) {
    return "The username 'admin' is reserved.";
  }
  return null;
}

export function validateUserDeletion(params: {
  actorUserId: number;
  actorUsername: string;
  targetUserId: number;
  targetUsername: string;
  totalUsers: number;
}): string | null {
  if (!isAdminUsername(params.actorUsername)) {
    return "Only the admin user can delete users.";
  }
  if (params.actorUserId === params.targetUserId) {
    return "You cannot delete your own active account.";
  }
  if (isAdminUsername(params.targetUsername)) {
    return "The admin account cannot be deleted.";
  }
  if (params.totalUsers <= 1) {
    return "Cannot delete the last remaining user.";
  }
  return null;
}
