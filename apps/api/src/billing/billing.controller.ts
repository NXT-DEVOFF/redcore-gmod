import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  Post,
  Req,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { Public } from '../common/decorators/public.decorator';
import { RequirePermissions } from '../common/decorators/permissions.decorator';
import type { AuthUser } from '../common/types';
import { BillingService } from './billing.service';
import { CreateBillingCheckoutDto } from './dto';

interface RawBodyRequest extends Request {
  rawBody?: Buffer;
}

@ApiTags('billing')
@Controller('billing')
export class BillingController {
  constructor(private readonly billing: BillingService) {}

  @Get('status')
  @RequirePermissions('settings.view')
  @ApiOperation({ summary: 'Etat du paiement et des offres' })
  status() {
    return this.billing.status();
  }

  @Post('checkout')
  @HttpCode(201)
  @RequirePermissions('settings.manage')
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @ApiOperation({ summary: 'Cree une session Stripe Checkout pour une offre mensuelle' })
  async checkout(@Body() dto: CreateBillingCheckoutDto, @CurrentUser() actor: AuthUser) {
    return this.billing.createCheckout(dto.planKey, dto.acceptedTerms, actor);
  }

  @Public()
  @Post('webhook')
  @HttpCode(200)
  @ApiOperation({ summary: 'Webhook Stripe signé (corps brut)' })
  async webhook(
    @Req() request: RawBodyRequest,
    @Headers('stripe-signature') signature?: string,
  ) {
    return this.billing.handleWebhook(request.rawBody, signature);
  }
}
