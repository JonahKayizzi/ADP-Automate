package ug.caa.adpautomate.account.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import ug.caa.adpautomate.account.AccountRole;

import java.time.Instant;
import java.util.UUID;

public final class UserDtos {

  private UserDtos() {}

  public record UserListItem(
      UUID id,
      String username,
      String displayName,
      String designation,
      String email,
      AccountRole role,
      boolean active,
      boolean mustChange,
      Instant lockedUntil,
      Instant lastLoginAt,
      boolean you
  ) {}

  public record CreateUserRequest(
      @NotBlank(message = "Full name is required.") String fullName,
      String designation,
      String email,
      @NotBlank(message = "Username is required.") String username,
      @NotNull(message = "Role is required.") AccountRole role,
      @NotBlank(message = "Temporary password is required.") String temporaryPassword,
      @NotBlank(message = "Confirm password is required.") String confirmPassword,
      boolean askForNewPassword
  ) {}

  public record UpdateUserRequest(
      @NotBlank(message = "Full name is required.") String fullName,
      String designation,
      String email,
      AccountRole role,
      Boolean active
  ) {}

  public record ResetPasswordRequest(
      @NotBlank(message = "Temporary password is required.") String temporaryPassword,
      @NotBlank(message = "Confirm password is required.") String confirmPassword
  ) {}
}
