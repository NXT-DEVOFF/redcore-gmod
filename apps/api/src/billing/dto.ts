import { IsBoolean, IsIn } from 'class-validator';
import { COMMERCIAL_PLAN_KEYS, type CommercialPlanKey } from '@redcore/shared';

export class CreateBillingCheckoutDto {
  @IsIn([...COMMERCIAL_PLAN_KEYS])
  planKey!: CommercialPlanKey;

  /** L'acceptation des CGU est obligatoire et versionnee. */
  @IsBoolean()
  acceptedTerms!: boolean;
}
