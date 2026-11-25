import type { UserRepositoryPort } from './user.repository.js';
import type { AuditService } from '../audit/audit.service.js';
import type { EmailSenderPort } from '../../common/ports/email-sender.port.js';
import { NotFoundError, BadRequestError } from '../../common/errors/app-error.js';
import type { IUser } from './user.model.js';

export interface UserResponseDto {
  id: string;
  email: string;
  role: string;
  status: string;
  createdAt: Date;
}

export function toUserResponseDto(user: IUser): UserResponseDto {
  return {
    id: user._id.toString(),
    email: user.email,
    role: user.role,
    status: user.status,
    createdAt: user.createdAt,
  };
}

export class UserService {
  constructor(
    private readonly userRepository: UserRepositoryPort,
    private readonly auditService: AuditService,
    private readonly emailSender: EmailSenderPort,
  ) {}

  async getPendingOrganisations(): Promise<UserResponseDto[]> {
    const organisations = await this.userRepository.findPendingOrganisations();
    return organisations.map(toUserResponseDto);
  }

  async approveOrganisation(adminId: string, orgId: string): Promise<UserResponseDto> {
    const user = await this.userRepository.findById(orgId);
    if (!user) {
      throw new NotFoundError('Organisation not found');
    }

    if (user.role !== 'hospital' && user.role !== 'bloodbank') {
      throw new BadRequestError('Only organisations (hospital, bloodbank) can be approved');
    }

    const updatedUser = await this.userRepository.updateStatus(orgId, 'active');
    if (!updatedUser) {
      throw new NotFoundError('Failed to update organisation status');
    }

    // Append-only audit log
    await this.auditService.logAction({
      actorId: adminId,
      action: 'ORGANISATION_APPROVED',
      targetId: orgId,
      details: {
        email: user.email,
        role: user.role,
        previousStatus: user.status,
      },
    });

    // Notify organisation via email
    await this.emailSender.send({
      to: user.email,
      subject: 'RaktSetu Account Approved',
      text: `Your ${user.role} account on RaktSetu has been approved. You may now log in to access the portal.`,
    });

    return toUserResponseDto(updatedUser);
  }

  async rejectOrganisation(
    adminId: string,
    orgId: string,
    reason?: string,
  ): Promise<UserResponseDto> {
    const user = await this.userRepository.findById(orgId);
    if (!user) {
      throw new NotFoundError('Organisation not found');
    }

    if (user.role !== 'hospital' && user.role !== 'bloodbank') {
      throw new BadRequestError('Only organisations (hospital, bloodbank) can be rejected');
    }

    const updatedUser = await this.userRepository.updateStatus(orgId, 'rejected');
    if (!updatedUser) {
      throw new NotFoundError('Failed to update organisation status');
    }

    // Append-only audit log
    await this.auditService.logAction({
      actorId: adminId,
      action: 'ORGANISATION_REJECTED',
      targetId: orgId,
      details: {
        email: user.email,
        role: user.role,
        previousStatus: user.status,
        reason: reason ?? 'Not specified',
      },
    });

    // Notify organisation via email
    await this.emailSender.send({
      to: user.email,
      subject: 'RaktSetu Account Application Update',
      text: `Your ${user.role} account application was not approved.${reason ? ` Reason: ${reason}` : ''}`,
    });

    return toUserResponseDto(updatedUser);
  }

  async getUserById(id: string): Promise<UserResponseDto> {
    const user = await this.userRepository.findById(id);
    if (!user) {
      throw new NotFoundError('User not found');
    }
    return toUserResponseDto(user);
  }
}
