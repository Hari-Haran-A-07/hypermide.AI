import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Param,
  Body,
  Query,
  Req,
  UseGuards,
  HttpCode,
  HttpStatus,
  ParseUUIDPipe,
} from '@nestjs/common';
import { ApiTags, ApiBearerAuth, ApiOperation, ApiQuery } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { ConversationsService } from './conversations.service';
import { CreateConversationDto, UpdateConversationDto } from './dto/conversation.dto';

@ApiTags('Conversations')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('conversations')
export class ConversationsController {
  constructor(private readonly conversationsService: ConversationsService) {}

  @Get()
  @ApiOperation({ summary: 'List authenticated user conversations' })
  @ApiQuery({ name: 'page', required: false, type: Number })
  @ApiQuery({ name: 'limit', required: false, type: Number })
  @ApiQuery({ name: 'search', required: false, type: String })
  @ApiQuery({ name: 'archived', required: false, type: Boolean })
  list(
    @Req() req: { user: { sub: string } },
    @Query('page') page?: string,
    @Query('limit') limit?: string,
    @Query('search') search?: string,
    @Query('archived') archived?: string,
  ) {
    const parsedPage = page ? Number(page) : 1;
    const parsedLimit = limit ? Number(limit) : 20;
    const archivedFilter =
      archived === 'true' ? true : archived === 'false' ? false : undefined;

    return this.conversationsService.listByUser(
      req.user.sub,
      Number.isFinite(parsedPage) ? parsedPage : 1,
      Number.isFinite(parsedLimit) ? parsedLimit : 20,
      { search, archived: archivedFilter },
    );
  }

  @Post()
  @ApiOperation({ summary: 'Create a new conversation for authenticated user' })
  create(
    @Req() req: { user: { sub: string } },
    @Body() dto: CreateConversationDto,
  ) {
    return this.conversationsService.create(req.user.sub, dto);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get conversation details and ordered messages' })
  findOne(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Req() req: { user: { sub: string } },
  ) {
    return this.conversationsService.findOwnedOrThrow(id, req.user.sub);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Update conversation title, pin/archive flags, or model' })
  update(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Req() req: { user: { sub: string } },
    @Body() dto: UpdateConversationDto,
  ) {
    return this.conversationsService.update(id, req.user.sub, dto);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Soft delete a conversation owned by authenticated user' })
  remove(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Req() req: { user: { sub: string } },
  ) {
    return this.conversationsService.softDelete(id, req.user.sub);
  }
}
