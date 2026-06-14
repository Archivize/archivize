import { OpenAITextToSpeech } from '@omnivore/text-to-speech-handler/build/src/openaiTextToSpeech'
import { Speech, SpeechState } from '../entity/speech'
import { authTrx } from '../repository'
import { uploadToBucket } from '../utils/uploads'
import { logger } from '../utils/logger'

export const TEXT_TO_SPEECH_JOB_NAME = 'text-to-speech'

export interface TextToSpeechJobData {
  userId: string
  speechId: string
  text: string
  voice: string
  textType?: 'text' | 'ssml'
  language?: string
  rate?: string
  isUltraRealisticVoice?: boolean
  bucket?: string
}

export const textToSpeechJob = async (data: TextToSpeechJobData) => {
  const {
    userId,
    speechId,
    text,
    voice,
    textType,
    language,
    rate,
    isUltraRealisticVoice,
    bucket,
  } = data

  const audioFileName = `speech/${speechId}.mp3`
  const speechMarksFileName = `speech/${speechId}.json`

  try {
    const synthesizer = new OpenAITextToSpeech()
    const output = await synthesizer.synthesizeTextToSpeech({
      text,
      key: speechId,
      voice,
      language,
      rate,
      isUltraRealisticVoice,
      // the synthesizer treats anything that is not 'ssml' as plain/html text
      textType: textType === 'ssml' ? 'ssml' : 'html',
    })

    if (!output.audioData || output.audioData.length === 0) {
      throw new Error('No audio data returned from synthesizer')
    }

    await uploadToBucket(audioFileName, output.audioData, undefined, bucket)
    await uploadToBucket(
      speechMarksFileName,
      Buffer.from(JSON.stringify(output.speechMarks)),
      undefined,
      bucket
    )

    await authTrx(
      (tx) =>
        tx.getRepository(Speech).update(speechId, {
          audioFileName,
          speechMarksFileName,
          state: SpeechState.COMPLETED,
        }),
      { uid: userId }
    )

    logger.info('[text-to-speech] synthesis completed', { speechId, userId })
  } catch (error) {
    logger.error('[text-to-speech] synthesis failed', { speechId, userId, error })

    await authTrx(
      (tx) =>
        tx.getRepository(Speech).update(speechId, {
          state: SpeechState.FAILED,
        }),
      { uid: userId }
    )

    throw error
  }
}
