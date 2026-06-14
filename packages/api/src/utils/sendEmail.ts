import { MailDataRequired } from '@sendgrid/helpers/classes/mail'
import { MailService } from '@sendgrid/mail'
import nodemailer from 'nodemailer'
import { logger } from './logger'

// SMTP path — used when SMTP_HOST is set
const sendViaSMTP = async (msg: MailDataRequired): Promise<boolean> => {
  const transporter = nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port: parseInt(process.env.SMTP_PORT || '587'),
    secure: process.env.SMTP_SECURE === 'true',
    auth: process.env.SMTP_USER
      ? {
          user: process.env.SMTP_USER,
          pass: process.env.SMTP_PASS,
        }
      : undefined,
  })

  const from =
    typeof msg.from === 'string'
      ? msg.from
      : msg.from
      ? `${msg.from.name} <${msg.from.email}>`
      : process.env.SMTP_FROM || 'no-reply@archivize.app'

  const to = Array.isArray(msg.to)
    ? msg.to.map((r) => (typeof r === 'string' ? r : r.email)).join(', ')
    : typeof msg.to === 'string'
    ? msg.to
    : (msg.to as { email: string }).email

  try {
    await transporter.sendMail({
      from,
      to,
      subject: msg.subject || '',
      html: typeof msg.html === 'string' ? msg.html : undefined,
      text: typeof msg.text === 'string' ? msg.text : undefined,
    })
    logger.info('email sent via SMTP', { to })
    return true
  } catch (error) {
    logger.error('SMTP send error', { error })
    return false
  }
}

// SendGrid path — used when SENDGRID_MSGS_API_KEY is set
const sendViaSendGrid = async (msg: MailDataRequired): Promise<boolean> => {
  const client = new MailService()
  client.setApiKey(process.env.SENDGRID_MSGS_API_KEY as string)
  try {
    await client.send(msg)
    logger.info('email sent via SendGrid')
    return true
  } catch (error) {
    logger.error('SendGrid send error', { error })
    return false
  }
}

export const sendEmail = async (msg: MailDataRequired): Promise<boolean> => {
  if (process.env.SMTP_HOST) {
    return sendViaSMTP(msg)
  }

  if (process.env.SENDGRID_MSGS_API_KEY) {
    return sendViaSendGrid(msg)
  }

  // Local dev: just log
  if (process.env.NODE_ENV !== 'production') {
    logger.info(
      '[email] No email provider configured. Email would have been sent:',
      {
        to: msg.to,
        subject: msg.subject,
      }
    )
    return true
  }

  logger.error(
    '[email] No email provider configured. Set SMTP_HOST or SENDGRID_MSGS_API_KEY.'
  )
  return false
}
