import { NextRequest, NextResponse } from 'next/server'
import OpenAI from 'openai'

const token = process.env['GITHUB_TOKEN']
const endpoint = 'https://models.github.ai/inference'
const defaultModel = 'openai/gpt-4o'

// Type definition for GitHub Catalog Model
interface GitHubCatalogModel {
    id: string
    name: string
    publisher: string
    summary: string
    rate_limit_tier: string
    supported_input_modalities: string[]
    supported_output_modalities: string[]
    tags: string[]
    registry: string
    version: string
    capabilities: string[]
    limits: {
        max_input_tokens: number
        max_output_tokens: number | null
    }
    html_url: string
}

// Function to fetch models from GitHub API
async function fetchGitHubModels(): Promise<string[]> {
    if (!token) {
        throw new Error('GITHUB_TOKEN is not configured')
    }

    try {
        const response = await fetch('https://models.github.ai/catalog/models', {
            headers: {
                Authorization: `Bearer ${token}`,
            },
        })

        if (!response.ok) {
            throw new Error(`Failed to fetch models: ${response.statusText}`)
        }

        const data: GitHubCatalogModel[] = await response.json()
        // Return only the model IDs
        return data?.map((model: GitHubCatalogModel) => model.id) || []
    } catch (error) {
        console.error('Error fetching GitHub models:', error)
        throw error
    }
}

export async function POST(request: NextRequest) {
    try {
        // Parse the request body
        const body = await request.json()
        const { message, model = defaultModel } = body

        // Validate input
        if (!message || typeof message !== 'string') {
            return NextResponse.json({ error: 'Message is required and must be a string' }, { status: 400 })
        }

        // Validate model if provided
        if (model && typeof model !== 'string') {
            return NextResponse.json({ error: 'Model must be a string' }, { status: 400 })
        }

        // Check if token is available
        if (!token) {
            return NextResponse.json({ error: 'GITHUB_TOKEN is not configured' }, { status: 500 })
        }

        // Initialize OpenAI client
        const client = new OpenAI({
            baseURL: endpoint,
            apiKey: token,
        })

        // Create chat completion
        const response = await client.chat.completions.create({
            messages: [
                { role: 'system', content: 'You are a helpful assistant.' },
                { role: 'user', content: message },
            ],
            model: model,
        })

        // Return the response
        return NextResponse.json({
            success: true,
            content: response.choices[0].message.content,
            usage: response.usage,
            model: model,
        })
    } catch (error) {
        console.error('API route encountered an error:', error)

        // Handle specific error types
        if (error instanceof Error) {
            return NextResponse.json(
                {
                    success: false,
                    error: error.message,
                },
                { status: 500 },
            )
        }

        // Generic error response
        return NextResponse.json(
            {
                success: false,
                error: 'An unexpected error occurred',
            },
            { status: 500 },
        )
    }
}

// GET method for listing available models
export async function GET() {
    try {
        // Fetch model IDs from GitHub API
        const models = await fetchGitHubModels()

        return NextResponse.json({
            success: true,
            endpoint: endpoint,
            defaultModel: defaultModel,
            models: models,
            totalModels: models.length,
        })
    } catch (error) {
        console.error('Error in GET /api/openai:', error)

        // Return error response
        return NextResponse.json(
            {
                success: false,
                error: error instanceof Error ? error.message : 'Failed to fetch models',
                message: 'Please ensure GITHUB_TOKEN is configured correctly',
            },
            { status: 500 },
        )
    }
}
