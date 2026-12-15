import { Transform, type TransformFnParams } from 'class-transformer';
import { IsBoolean } from 'class-validator';

// Empeche la conversion implicite du pipe global ("false" -> true) : le
// drapeau doit etre un vrai booleen JSON.
function rawField({ obj, key, value }: TransformFnParams): unknown {
  return obj && typeof obj === 'object' ? (obj as Record<string, unknown>)[key] : value;
}

export class UpdateMarketplaceModuleDto {
  @Transform(rawField)
  @IsBoolean({ message: 'enabled doit etre un booleen.' })
  enabled!: boolean;
}
