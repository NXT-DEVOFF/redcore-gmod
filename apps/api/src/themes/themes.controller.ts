import { Body, Controller, Get, Put } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { RequirePermissions } from '../common/decorators/permissions.decorator';
import { Public } from '../common/decorators/public.decorator';
import type { AuthUser } from '../common/types';
import { UpdateThemeDto } from './dto';
import { ThemesService } from './themes.service';

@ApiTags('themes')
@Controller('themes')
export class ThemesController {
  constructor(private readonly themes: ThemesService) {}

  @Public()
  @Get()
  @ApiOperation({ summary: 'Theme public actif (palette resolue) et presets disponibles' })
  async current() {
    return this.themes.current();
  }

  @Put()
  @RequirePermissions('themes.manage')
  @ApiOperation({ summary: 'Enregistre le theme personnalise (preset ou couleur personnalisee)' })
  async update(@Body() dto: UpdateThemeDto, @CurrentUser() actor: AuthUser) {
    return this.themes.update(dto, actor);
  }
}
