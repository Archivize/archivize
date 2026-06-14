import { env } from '../env'
import { generateVerificationToken } from '../utils/auth'
import { enqueueSendEmail } from '../utils/createTask'
import { logger } from '../utils/logger'

export const sendNewAccountVerificationEmail = async (user: {
  id: string
  name: string
  email: string
}): Promise<boolean> => {
  // generate confirmation link
  const token = await generateVerificationToken({ id: user.id })
  const link = `${env.client.url}/auth/confirm-email/${token}`
  // send email
  const dynamicTemplateData = {
    link,
  }

  const result = await enqueueSendEmail({
    userId: user.id,
    to: user.email,
    subject: 'Confirm your Archivize account',
    html: `<p>Hi ${user.name},</p><p>Please confirm your email address by clicking the link below:</p><p><a href="${link}">Confirm email</a></p><p>Or copy this link: ${link}</p>`,
    dynamicTemplateData: dynamicTemplateData,
    templateId: env.sendgrid.confirmationTemplateId,
  })

  return !!result
}

export const sendAccountChangeEmail = async (user: {
  id: string
  name: string
  email: string
}): Promise<boolean> => {
  // generate verification link
  const token = await generateVerificationToken({
    id: user.id,
    email: user.email,
  })
  const link = `${env.client.url}/auth/reset-password/${token}`
  // send email
  const dynamicTemplateData = {
    link,
  }

  const result = await enqueueSendEmail({
    userId: user.id,
    to: user.email,
    subject: 'Reset your Archivize password',
    html: `<p>Hi ${user.name},</p><p>Click the link below to reset your password:</p><p><a href="${link}">Reset password</a></p><p>Or copy this link: ${link}</p><p>If you did not request this, ignore this email.</p>`,
    dynamicTemplateData: dynamicTemplateData,
    templateId: env.sendgrid.verificationTemplateId,
  })

  return !!result
}

export const sendPasswordResetEmail = async (user: {
  id: string
  name: string
  email: string
}): Promise<boolean> => {
  // generate link
  const token = await generateVerificationToken({ id: user.id })
  const link = `${env.client.url}/auth/reset-password/${token}`
  // send email
  const dynamicTemplateData = {
    link,
  }

  const result = await enqueueSendEmail({
    userId: user.id,
    to: user.email,
    subject: 'Reset your Archivize password',
    html: `<p>Click the link below to reset your password:</p><p><a href="${link}">Reset password</a></p><p>Or copy this link: ${link}</p>`,
    dynamicTemplateData: dynamicTemplateData,
    templateId: env.sendgrid.resetPasswordTemplateId,
  })

  return !!result
}

export const sendExportJobEmail = async (
  userId: string,
  state: 'completed' | 'failed' | 'started',
  urlToDownload?: string
) => {
  let subject = ''
  let html = ''

  switch (state) {
    case 'completed':
      if (!urlToDownload) {
        throw new Error('urlToDownload is required')
      }

      subject = 'Your Omnivore export is ready'
      html = `<p>Your export is ready. You can download it from the following link: <a href="${urlToDownload}">${urlToDownload}</a></p>`
      break
    case 'failed':
      subject = 'Your Omnivore export failed'
      html = '<p>Your export failed. Please try again later.</p>'
      break
    case 'started':
      subject = 'Your Omnivore export has started'
      html =
        '<p>Your export has started. You will receive an email once it is completed.</p>'
      break
    default:
      throw new Error('Invalid state')
  }

  logger.info('enqueing email job:', {
    userId,
    subject,
    html,
  })

  return enqueueSendEmail({
    userId,
    subject,
    html,
  })
}
