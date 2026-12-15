import { rateLimit } from 'express-rate-limit';
import { config } from './config.js';

const make = (minutes, limit, message = 'Too many attempts. Please wait a few minutes and try again.') =>
  rateLimit({ windowMs: minutes * 60e3, limit, standardHeaders: 'draft-8', legacyHeaders: false, skip: () => !config.rateLimit, message: { error: message } });

export const limits = {
  all: make(1, 300, 'Too many requests. Please slow down.'),
  login: make(15, 20),
  register: make(60, 10),
  email: make(60, 8),
  contact: make(60, 6),
  money: make(10, 40),
};
