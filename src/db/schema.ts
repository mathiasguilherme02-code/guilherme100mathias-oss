import { relations } from 'drizzle-orm';
import {
  boolean,
  integer,
  jsonb,
  pgTable,
  serial,
  text,
  timestamp,
} from 'drizzle-orm/pg-core';

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull(),
  createdAt: timestamp('created_at').defaultNow(),
});

export const produtos = pgTable('produtos', {
  id: text('id').primaryKey(),
  nome: text('nome').notNull(),
  descricao: text('descricao').notNull().default(''),
  preco: text('preco').notNull().default(''),
  precoOferta: text('preco_oferta').notNull().default(''),
  imagemUrl: text('imagem_url').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow(),
  updatedAt: timestamp('updated_at').defaultNow(),
});

export const appSettings = pgTable('app_settings', {
  docKey: text('doc_key').primaryKey(),
  data: jsonb('data').$type<Record<string, any>>().notNull().default({}),
  updatedAt: timestamp('updated_at').defaultNow(),
});

export const clients = pgTable('clients', {
  id: text('id').primaryKey(),
  cpf: text('cpf').notNull(),
  nomeCompleto: text('nome_completo').notNull(),
  dataCadastro: text('data_cadastro').notNull().default(''),
  dataAtualizacaoDados: text('data_atualizacao_dados').notNull().default(''),
  fichaVisualizada: boolean('ficha_visualizada').notNull().default(false),
  arquivos: jsonb('arquivos').$type<any[]>().notNull().default([]),
  dados: jsonb('dados').$type<Record<string, any>>().notNull().default({}),
  createdAt: timestamp('created_at').defaultNow(),
  updatedAt: timestamp('updated_at').defaultNow(),
});

export const chats = pgTable('chats', {
  clientId: text('client_id').primaryKey(),
  clientName: text('client_name').notNull().default(''),
  lastMessage: text('last_message').notNull().default(''),
  lastMessageTimestamp: text('last_message_timestamp').notNull().default(''),
  lastSender: text('last_sender').notNull().default('client'),
  unreadAdmin: integer('unread_admin').notNull().default(0),
  unreadClient: integer('unread_client').notNull().default(0),
  updatedAt: timestamp('updated_at').defaultNow(),
});

export const chatMessages = pgTable('chat_messages', {
  id: text('id').primaryKey(),
  clientId: text('client_id')
    .notNull()
    .references(() => chats.clientId, { onDelete: 'cascade' }),
  sender: text('sender').notNull(),
  text: text('text').notNull().default(''),
  timestamp: text('timestamp').notNull(),
  read: boolean('read').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow(),
});

export const whatsappScheduleLogs = pgTable('whatsapp_schedule_logs', {
  id: text('id').primaryKey(),
  clientId: text('client_id').notNull().default(''),
  status: text('status').notNull().default('pending'),
  dateISO: text('date_iso').notNull().default(''),
  data: jsonb('data').$type<Record<string, any>>().notNull().default({}),
  updatedAt: timestamp('updated_at').defaultNow(),
});

export const auditHistory = pgTable('audit_history', {
  id: text('id').primaryKey(),
  type: text('type').notNull().default(''),
  clientId: text('client_id').notNull().default(''),
  timestamp: text('timestamp').notNull().default(''),
  data: jsonb('data').$type<Record<string, any>>().notNull().default({}),
});

export const pushSubscriptions = pgTable('push_subscriptions', {
  id: text('id').primaryKey(),
  endpoint: text('endpoint').notNull().default(''),
  data: jsonb('data').$type<Record<string, any>>().notNull().default({}),
  updatedAt: timestamp('updated_at').defaultNow(),
});

export const pushSentLogs = pgTable('push_sent_logs', {
  id: text('id').primaryKey(),
  dateISO: text('date_iso').notNull().default(''),
  sentAt: text('sent_at').notNull().default(''),
});

export const adminTransactions = pgTable('admin_transactions', {
  id: text('id').primaryKey(),
  data: jsonb('data').$type<Record<string, any>>().notNull().default({}),
  updatedAt: timestamp('updated_at').defaultNow(),
});

export const chatsRelations = relations(chats, ({ many }) => ({
  messages: many(chatMessages),
}));

export const chatMessagesRelations = relations(chatMessages, ({ one }) => ({
  chat: one(chats, {
    fields: [chatMessages.clientId],
    references: [chats.clientId],
  }),
}));
