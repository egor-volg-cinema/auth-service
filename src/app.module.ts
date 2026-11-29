import { UserModule } from '@infrastructure/clients/users.module'
import { TelegramModule } from '@modules/telegram/telegram.module'
import { Module } from '@nestjs/common'
import { ConfigModule, ConfigService } from '@nestjs/config'
import { ObservabilityModule } from '@observability/observability.module'
import { validateEnv } from '@validators'
import { LoggerModule } from 'nestjs-pino'

import { MessagingModule } from './infrastructure/messaging/messaging.module'
import { PrismaModule } from './infrastructure/prisma/prisma.module'
import { RedisModule } from './infrastructure/redis/redis.module'
import { AccountModule } from './modules/account/account.module'
import { AuthModule } from './modules/auth/auth.module'
import { OtpModule } from './modules/otp/otp.module'
import { TokenModule } from './modules/token/token.module'

const configService = new ConfigService()

const modulesConfig = {
	validate: validateEnv,
	isGlobal: true,
	envFilePath: [
		`.env.${configService.get('NODE_ENV')}.local`,
		`.env.${configService.get('NODE_ENV')}`,
		'.env'
	]
}

const loggerConfig = {
	pinoHttp: {
		level: configService.getOrThrow<string>('LOG_LVL'),
		transport: {
			target: 'pino/file',
			options: {
				destination: '/var/log/services/auth/auth.log',
				mkdir: true
			}
		},
		messageKey: 'msg',
		customProps: () => ({
			service: 'auth-service'
		})
	}
}

@Module({
	imports: [
		ConfigModule.forRoot(modulesConfig),
		LoggerModule.forRoot(loggerConfig),
		ObservabilityModule,
		PrismaModule,
		RedisModule,
		AuthModule,
		OtpModule,
		AccountModule,
		TelegramModule,
		TokenModule,
		MessagingModule,
		UserModule
	]
})
export class AppModule {}
