import { describe, expect, it } from "vitest";
import {
  isAdminUsername,
  validateAdminUserUpdate,
  validateUserCreation,
  validateUserDeletion,
} from "../user-rules";

describe("user-rules", () => {
  it("recognizes admin username case-insensitively and trimmed", () => {
    expect(isAdminUsername("admin")).toBe(true);
    expect(isAdminUsername("Admin")).toBe(true);
    expect(isAdminUsername(" admin ")).toBe(true);
    expect(isAdminUsername("operator")).toBe(false);
  });

  it("allows only admin to create non-admin users", () => {
    expect(
      validateUserCreation({
        actorUsername: "admin",
        targetUsername: "operator1",
      })
    ).toBeNull();

    expect(
      validateUserCreation({
        actorUsername: "operator1",
        targetUsername: "operator2",
      })
    ).toMatch(/only the admin/i);

    expect(
      validateUserCreation({
        actorUsername: "admin",
        targetUsername: "Admin",
      })
    ).toMatch(/reserved/i);
  });

  it("allows only admin to update users and protects admin username", () => {
    expect(
      validateAdminUserUpdate({
        actorUsername: "operator1",
        targetUsername: "operator1",
        nextUsername: "operator1",
      })
    ).toMatch(/only the admin/i);

    expect(
      validateAdminUserUpdate({
        actorUsername: "admin",
        targetUsername: "admin",
        nextUsername: "superadmin",
      })
    ).toMatch(/cannot be changed/i);

    expect(
      validateAdminUserUpdate({
        actorUsername: "admin",
        targetUsername: "operator1",
        nextUsername: "admin",
      })
    ).toMatch(/reserved/i);

    expect(
      validateAdminUserUpdate({
        actorUsername: "admin",
        targetUsername: "admin",
        nextUsername: "admin",
      })
    ).toBeNull();

    expect(
      validateAdminUserUpdate({
        actorUsername: "admin",
        targetUsername: "operator1",
        nextUsername: "op2",
      })
    ).toBeNull();
  });

  it("allows only admin to delete non-admin, non-self users", () => {
    expect(
      validateUserDeletion({
        actorUserId: 2,
        actorUsername: "operator1",
        targetUserId: 3,
        targetUsername: "operator2",
        totalUsers: 3,
      })
    ).toMatch(/only the admin/i);

    expect(
      validateUserDeletion({
        actorUserId: 1,
        actorUsername: "admin",
        targetUserId: 1,
        targetUsername: "admin",
        totalUsers: 2,
      })
    ).toMatch(/own active account/i);

    expect(
      validateUserDeletion({
        actorUserId: 1,
        actorUsername: "admin",
        targetUserId: 2,
        targetUsername: "admin",
        totalUsers: 2,
      })
    ).toMatch(/admin account cannot be deleted/i);

    expect(
      validateUserDeletion({
        actorUserId: 1,
        actorUsername: "admin",
        targetUserId: 2,
        targetUsername: "operator1",
        totalUsers: 2,
      })
    ).toBeNull();
  });
});
