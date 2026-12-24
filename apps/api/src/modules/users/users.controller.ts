import { Controller, Get, Patch, Body, Query, Req, UseGuards } from '@nestjs/common';
import { ApiTags, ApiBearerAuth, ApiOperation, ApiQuery } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { UsersService } from './users.service';
import { UpdateProfileDto } from './dto/update-profile.dto';

@ApiTags('Users')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('users')
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  @Get('me')
  @ApiOperation({ summary: 'Get authenticated user profile and subscription tier' })
  getProfile(@Req() req: { user: { sub: string } }) {
    return this.usersService.getProfile(req.user.sub);
  }

  @Patch('me')
  @ApiOperation({ summary: 'Update authenticated user profile settings' })
  updateProfile(
    @Req() req: { user: { sub: string } },
    @Body() dto: UpdateProfileDto,
  ) {
    return this.usersService.updateProfile(req.user.sub, dto);
  }

  @Get('me/notifications')
  @ApiOperation({ summary: 'Get recent real task and approval notifications for authenticated user' })
  @ApiQuery({ name: 'limit', required: false, type: Number })
  getNotifications(
    @Req() req: { user: { sub: string } },
    @Query('limit') limit?: string,
  ) {
    const parsedLimit = limit ? Number(limit) : 15;
    return this.usersService.getNotifications(
      req.user.sub,
      Number.isFinite(parsedLimit) ? parsedLimit : 15,
    );
  }
}
