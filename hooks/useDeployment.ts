'use client'

import { useCallback, useState } from 'react'

interface DeploymentData {
    id: string | null
    url: string | null
    status: string
    message?: string
    error?: string
}

function formatError(errorString: string): string {
    try {
        const bodyMatch = errorString.match(/Body: ({.*})/s)
        if (bodyMatch) {
            const errorBody = JSON.parse(bodyMatch[1])

            const code = errorBody.error?.code || 'unknown_error'
            const message = errorBody.error?.message || errorString

            return `[${code}] ${message}`
        }

        return errorString
    } catch (e) {
        return errorString
    }
}

export function useDeployment() {
    const [deployment, setDeployment] = useState<DeploymentData | null>(null)

    const startDeployment = useCallback(async () => {
        setDeployment(null)

        try {
            const response = await fetch('/api/deploy', {
                method: 'POST',
            })

            if (!response.body) {
                throw new Error('Response body is null')
            }

            const reader = response.body.getReader()
            const decoder = new TextDecoder()
            let shouldStop = false // ✅ 添加标志变量

            while (true) {
                const { done, value } = await reader.read()

                if (done) break

                const chunk = decoder.decode(value, { stream: true })
                const lines = chunk.split('\n')

                for (const line of lines) {
                    if (line.startsWith('data: ')) {
                        const jsonStr = line.slice(6)

                        console.log(jsonStr, 'source jsonStr')

                        try {
                            const data = JSON.parse(jsonStr)

                            console.log(data, 'json data')

                            let formattedError = data.error

                            if (data.error && data.status === 'ERROR') {
                                formattedError = formatError(data.error)
                            }

                            setDeployment({
                                id: data.id ?? null,
                                url: data.url ?? null,
                                status: data.status,
                                message: data.message,
                                error: formattedError,
                            })

                            if (
                                data.status === 'ERROR' ||
                                data.status === 'TIMEOUT' ||
                                data.status === 'CANCELED' ||
                                data.status === 'READY'
                            ) {
                                reader.cancel()
                                shouldStop = true // ✅ 设置标志
                                break // 跳出 for 循环
                            }
                        } catch (e) {
                            console.error('解析 JSON 失败:', e)
                        }
                    }
                }

                // ✅ 检查标志，跳出 while 循环
                if (shouldStop) {
                    break
                }
            }
        } catch (err) {
            const errorMessage = err instanceof Error ? err.message : 'Unknown error'
            setDeployment({
                id: null,
                url: null,
                status: 'ERROR',
                error: formatError(errorMessage),
            })
        }
    }, [])

    console.log(deployment, 'use deployment')

    return { deployment, startDeployment }
}
