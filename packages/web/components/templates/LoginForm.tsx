import Link from 'next/link'
import { StyledText, StyledTextSpan } from '../elements/StyledText'
import { VStack, Box, SpanBox } from '../elements/LayoutPrimitives'
import { styled } from '../tokens/stitches.config'
import { appleAuthRedirectURI } from '../../lib/appConfig'
import { AppleIdButton } from './auth/AppleIdButton'

export type LoginFormProps = {
  errorMessage?: string
}

export function LoginForm(props: LoginFormProps): JSX.Element {
  const StyledTextHeadline = styled('h1', {
    fontStyle: 'normal',
    fontWeight: '700',
    fontSize: '45px',
    lineHeight: '53px',
    color: '#FFFFFF',
    m: '0px',
  })

  return (
    <VStack
      alignment="start"
      distribution="center"
      css={{
        gap: '8px',
        maxWidth: '593px',
        '@mdDown': {
          maxWidth: '85%',
        },
      }}
    >
      <StyledTextHeadline>
        Read-it-later for serious readers.
      </StyledTextHeadline>
      <StyledText
        css={{
          fontStyle: 'normal',
          fontWeight: '400',
          fontSize: '18px',
          lineHeight: '120%',
          m: '0px',
          color: '#898989',
        }}
      >
        Save articles and read them later in our distraction-free reader.
      </StyledText>
      <Link passHref href="/about" style={{ textDecoration: 'none' }}>
        <StyledText
          css={{
            fontStyle: 'normal',
            fontWeight: '400',
            fontSize: '18px',
            lineHeight: '120%',
            m: '0px',
            color: '#898989',
          }}
        >
          Learn More -&gt;
        </StyledText>
      </Link>

      <SpanBox css={{ height: '24px' }} />

      <VStack alignment="start" distribution="center">
        {appleAuthRedirectURI && (
          <Box
            style={{
              cursor: 'pointer',
              display: 'inline-flex',
              width: '210px',
              height: '40px',
            }}
          >
            <AppleIdButton
              clientId="app.omnivore"
              scope="name email"
              state="web:login"
              redirectURI={appleAuthRedirectURI}
              responseMode="form_post"
              responseType="code id_token"
            />
          </Box>
        )}
        <Link href="/auth/email-login" passHref legacyBehavior>
          <StyledTextSpan
            style="actionLink"
            css={{ color: '#EDEDED', pt: '12px' }}
          >
            Continue with Email
          </StyledTextSpan>
        </Link>
      </VStack>
      <TermAndConditionsFooter />
    </VStack>
  )
}

export function TermAndConditionsFooter(): JSX.Element {
  return (
    <StyledText
      style="caption"
      css={{
        maxWidth: '220px',
        textAlign: 'left',
        color: '$omnivoreLightGray',
      }}
    >
      By signing up, you agree to Omnivore’s{' '}
      <Link href="/terms" passHref legacyBehavior>
        <StyledTextSpan
          style="captionLink"
          css={{ color: '$omnivoreLightGray' }}
        >
          Terms of Service
        </StyledTextSpan>
      </Link>{' '}
      and{' '}
      <Link href="/privacy" passHref legacyBehavior>
        <StyledTextSpan
          style="captionLink"
          css={{ color: '$omnivoreLightGray' }}
        >
          Privacy Policy
        </StyledTextSpan>
      </Link>
    </StyledText>
  )
}
