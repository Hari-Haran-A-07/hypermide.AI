import {
  Controller,
  Get,
  Post,
  Param,
  Body,
  Req,
  UseGuards,
  ParseUUIDPipe,
} from '@nestjs/common';
import { ApiTags, ApiBearerAuth, ApiOperation } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { MessagesService } from './messages.service';
import { CreateMessageDto } from './dto/create-message.dto';

@ApiTags('Messages')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('conversations/:conversationId/messages')
export class MessagesController {
  constructor(private readonly messagesService: MessagesService) {}

  @Get()
  @ApiOperation({ summary: 'List ordered messages in an owned conversation' })
  listByConversation(
    @Param('conversationId', new ParseUUIDPipe()) conversationId: string,
    @Req() req: { user: { sub: string } },
  ) {
    return this.messagesService.listByConversation(conversationId, req.user.sub);
  }

  @Post()
  @ApiOperation({ summary: 'Append a message to an owned conversation' })
  create(
    @Param('conversationId', new ParseUUIDPipe()) conversationId: string,
    @Body() dto: CreateMessageDto,
    @Req() req: { user: { sub: string } },
  ) {
    return this.messagesService.create(conversationId, dto, req.user.sub);
  }
}
