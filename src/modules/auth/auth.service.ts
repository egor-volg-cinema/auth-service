import { status } from '@grpc/grpc-js'
import { UserClientGrpc } from '@infrastructure/clients/users.grpc'
import { MessagingService } from '@infrastructure/messaging/messaging.service'
import { TokenService } from '@modules/token/token.service'
import { Injectable } from '@nestjs/common'
import { RpcException } from '@nestjs/microservices'
import { Account } from '@prisma/generated/client'
import type {
	RefreshRequest,
	SendOtpRequest,
	VerifyOtpRequest
} from '@teacinema/contracts/gen/ts/auth'
import { PinoLogger } from 'nestjs-pino'

import { OtpService } from '../otp/otp.service'
import { UserRepository } from '../shared'

@Injectable()
export class AuthService {
	public constructor(
		private readonly logger: PinoLogger,
		private readonly tokenService: TokenService,
		private readonly messagingService: MessagingService,
		private readonly userClient: UserClientGrpc,
		private readonly userRepository: UserRepository,
		private readonly otpService: OtpService
	) {
		this.logger.setContext(AuthService.name)
	}

	public async sendOtp(data: SendOtpRequest) {
		const { identifier, type } = data

		this.logger.info(`OTP request received: ${identifier}, ${type}`)

		let account: Account | null

		if (type === 'phone')
			account = await this.userRepository.findByPhone(identifier)
		else account = await this.userRepository.findByEmail(identifier)

		if (!account) {
			account = await this.userRepository.create({
				email: type === 'email' ? identifier : null,
				phone: type === 'phone' ? identifier : null
			})

			this.logger.info(
				`Account not found, creating new account for ${identifier}`
			)
		}

		const { code } = await this.otpService.sendOtp(
			identifier,
			type as 'phone' | 'email'
		)

		await this.messagingService.otpRequested({
			identifier,
			type,
			code
		})

		this.logger.info(`OTP sent successfully to ${identifier}`)

		return { ok: true }
	}

	public async verifyOtp(data: VerifyOtpRequest) {
		const { identifier, type, code } = data

		this.logger.info(
			`OTP verification attempt: ${identifier}, code=${code}`
		)

		await this.otpService.verifyOtp(
			identifier,
			code,
			type as 'phone' | 'email'
		)

		let account: Account | null

		if (type === 'phone')
			account = await this.userRepository.findByPhone(identifier)
		else account = await this.userRepository.findByEmail(identifier)

		if (!account) {
			this.logger.warn(`Account not found: ${identifier}`)
			throw new RpcException({
				code: status.NOT_FOUND,
				details: 'Account not found.'
			})
		}

		if (type === 'phone' && !account.isPhoneVerified)
			await this.userRepository.update(account.id, {
				isPhoneVerified: true
			})

		if (type === 'email' && !account.isEmailVerified)
			await this.userRepository.update(account.id, {
				isEmailVerified: true
			})

		this.logger.info(`Account verified: ${identifier}`)

		this.userClient.create({ id: account.id }).subscribe({
			error: err => this.logger.error('user create failed', err)
		})

		return this.tokenService.generateToken(account.id)
	}

	public refresh(data: RefreshRequest) {
		const { refreshToken } = data

		this.logger.debug('Refresh token requested')

		const result = this.tokenService.verifyToken(refreshToken)

		if (!result.valid) {
			this.logger.warn(`Invalid refresh token: reason=${result.reason}`)

			throw new RpcException({
				code: status.UNAUTHENTICATED,
				details: result.reason
			})
		}

		this.logger.info(`Refresh token verified for user=${result.userId}`)

		return this.tokenService.generateToken(result.userId!)
	}
}
