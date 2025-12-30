/**
 * ============================================================================
 * Vercel 自动化部署 API 路由
 * Vercel Automated Deployment API Route
 * ============================================================================
 *
 * 【功能概述 | Overview】
 * 本模块提供一个 RESTful API 端点，通过 Vercel SDK 实现自动化部署流程。
 * 整个部署过程包括：项目创建 → 环境变量配置 → 代码部署 → 状态监控
 *
 * This module provides a RESTful API endpoint for automated deployment via Vercel SDK.
 * The deployment process includes: Project Creation → Env Config → Code Deploy → Status Monitor
 *
 * 【API 端点 | Endpoint】
 * POST /api/deploy
 *
 * 【响应格式 | Response Format】
 * Server-Sent Events (SSE) - 实时流式推送部署状态更新
 * Server-Sent Events (SSE) - Real-time streaming of deployment status updates
 *
 * 【环境变量依赖 | Environment Dependencies】
 * ┌─────────────────┬────────────────────────────────────────────────────┐
 * │ 变量名          │ 说明                                                │
 * ├─────────────────┼────────────────────────────────────────────────────┤
 * │ VERCEL_TOKEN    │ Vercel API 访问令牌，需具备项目创建和部署权限        │
 * │                 │ Vercel API token with project creation & deploy    │
 * │                 │ permissions                                        │
 * └─────────────────┴────────────────────────────────────────────────────┘
 *
 * 【SSE 事件状态码 | SSE Event Status Codes】
 * ┌───────────────────┬────────────────────────────────────────────────┐
 * │ 状态码            │ 含义                                            │
 * ├───────────────────┼────────────────────────────────────────────────┤
 * │ PROJECT_CREATED   │ 项目创建成功 | Project created successfully     │
 * │ PROJECT_ENV_CREATED│ 环境变量配置完成 | Env vars configured         │
 * │ QUEUED            │ 部署任务已入队 | Deployment queued              │
 * │ INITIALIZING      │ 部署初始化中 | Deployment initializing          │
 * │ BUILDING          │ 项目构建中 | Project building                   │
 * │ READY             │ 部署成功完成 | Deployment successful            │
 * │ ERROR             │ 部署失败 | Deployment failed                    │
 * │ CANCELED          │ 部署被取消 | Deployment canceled                │
 * │ TIMEOUT           │ 轮询超时 | Polling timeout exceeded             │
 * └───────────────────┴────────────────────────────────────────────────┘
 */

import { Vercel } from '@vercel/sdk'

// ============================================================================
// 常量配置区 | Constants Configuration
// ============================================================================

/**
 * Vercel SDK 客户端实例
 * Vercel SDK Client Instance
 *
 * 使用环境变量中的 Bearer Token 进行 API 身份验证
 * 该 Token 需要在 Vercel 控制台生成，并授予相应权限
 *
 * Uses Bearer Token from environment variables for API authentication.
 * The token must be generated in Vercel dashboard with appropriate permissions.
 */
const vercel = new Vercel({
    bearerToken: process.env.VERCEL_TOKEN,
})

/**
 * 部署状态轮询最大次数
 * Maximum Deployment Status Polling Attempts
 *
 * 计算公式：MAX_CHECKS × 轮询间隔(5秒) = 最大等待时间
 * Formula: MAX_CHECKS × polling interval (5s) = max wait time
 *
 * 当前配置：120 × 5秒 = 600秒 = 10分钟
 * Current config: 120 × 5s = 600s = 10 minutes
 *
 * 设计目的：
 * 1. 防止因部署卡住导致的无限轮询
 * 2. 避免长时间占用服务器资源
 * 3. 为大型项目预留足够的构建时间
 *
 * Design purposes:
 * 1. Prevent infinite polling due to stuck deployments
 * 2. Avoid prolonged server resource occupation
 * 3. Allow sufficient build time for large projects
 */
const MAX_CHECKS = 120

/**
 * 轮询间隔时间（毫秒）
 * Polling Interval (milliseconds)
 *
 * 每次查询部署状态之间的等待时间
 * Wait time between each deployment status query
 */
const POLLING_INTERVAL_MS = 5000

// ============================================================================
// 辅助函数区 | Helper Functions
// ============================================================================

/**
 * 创建 SSE 格式的消息数据
 * Create SSE formatted message data
 *
 * @param data - 要发送的数据对象 | Data object to send
 * @returns 符合 SSE 规范的格式化字符串 | SSE-compliant formatted string
 *
 * SSE 消息格式说明：
 * - 以 "data: " 开头
 * - JSON 字符串化的数据
 * - 以双换行符 "\n\n" 结尾（表示消息结束）
 *
 * SSE message format:
 * - Starts with "data: "
 * - JSON stringified data
 * - Ends with double newline "\n\n" (indicates message end)
 */
const createSSEMessage = (data: Record<string, unknown>): string => {
    return `data: ${JSON.stringify(data)}\n\n`
}

/**
 * 延迟执行函数
 * Delay execution function
 *
 * @param ms - 延迟毫秒数 | Delay in milliseconds
 * @returns Promise，在指定时间后 resolve | Promise that resolves after specified time
 *
 * 用于在轮询循环中创建等待间隔
 * Used to create wait intervals in polling loops
 */
const delay = (ms: number): Promise<void> => {
    return new Promise((resolve) => setTimeout(resolve, ms))
}

// ============================================================================
// 主处理函数 | Main Handler
// ============================================================================

/**
 * POST 请求处理函数 - 执行完整的 Vercel 部署流程
 * POST Request Handler - Execute complete Vercel deployment process
 *
 * 【执行流程 | Execution Flow】
 *
 *    ┌─────────────────┐
 *    │   接收请求       │
 *    │ Receive Request │
 *    └────────┬────────┘
 *             │
 *             ▼
 *    ┌─────────────────┐
 *    │  1. 创建项目     │  ──→ 发送 PROJECT_CREATED 事件
 *    │  Create Project │      Send PROJECT_CREATED event
 *    └────────┬────────┘
 *             │
 *             ▼
 *    ┌─────────────────┐
 *    │ 2. 配置环境变量  │  ──→ 发送 PROJECT_ENV_CREATED 事件
 *    │  Configure Env  │      Send PROJECT_ENV_CREATED event
 *    └────────┬────────┘
 *             │
 *             ▼
 *    ┌─────────────────┐
 *    │  3. 触发部署     │  ──→ 发送初始状态事件
 *    │ Trigger Deploy  │      Send initial status event
 *    └────────┬────────┘
 *             │
 *             ▼
 *    ┌─────────────────┐
 *    │  4. 轮询状态     │  ──→ 持续发送状态更新事件
 *    │  Poll Status    │      Continuously send status events
 *    └────────┬────────┘
 *             │
 *             ▼
 *    ┌─────────────────┐
 *    │  5. 返回结果     │  ──→ 发送最终状态事件
 *    │ Return Result   │      Send final status event
 *    └─────────────────┘
 *
 * @returns {Response} SSE 流式响应对象 | SSE streaming Response object
 */
export async function POST() {
    // 创建文本编码器，用于将字符串转换为 Uint8Array
    // 这是 ReadableStream 所需的数据格式
    // Create text encoder to convert strings to Uint8Array
    // This is the data format required by ReadableStream
    const encoder = new TextEncoder()

    /**
     * 生成唯一项目名称
     * Generate unique project name
     *
     * 使用 "demo" 前缀 + 当前时间戳，确保每次部署创建独立项目
     * 时间戳保证了项目名称的唯一性，避免命名冲突
     *
     * Uses "demo" prefix + current timestamp to ensure unique project per deployment
     * Timestamp guarantees uniqueness and prevents naming conflicts
     *
     * 示例 | Example: "demo1699876543210"
     */
    const projectName = 'demo' + Date.now()

    /**
     * 创建 SSE 可读流
     * Create SSE ReadableStream
     *
     * ReadableStream 允许我们以流式方式向客户端推送数据
     * 客户端可以实时接收部署状态更新，无需等待整个过程完成
     *
     * ReadableStream allows streaming data to client
     * Client receives real-time deployment updates without waiting for completion
     */
    const stream = new ReadableStream({
        /**
         * 流启动时的回调函数
         * Callback function when stream starts
         *
         * @param controller - 流控制器，用于入队数据和关闭流
         *                     Stream controller for enqueueing data and closing stream
         */
        async start(controller) {
            try {
                // ============================================================
                // 步骤 1: 创建 Vercel 项目
                // Step 1: Create Vercel Project
                // ============================================================

                /**
                 * 调用 Vercel API 创建新项目
                 * Call Vercel API to create new project
                 *
                 * 配置说明 | Configuration:
                 * - name: 项目唯一标识符 | Project unique identifier
                 * - framework: 指定框架类型，影响构建配置 | Framework type, affects build config
                 * - gitRepository: 关联的 GitHub 仓库信息 | Associated GitHub repository info
                 *   - type: 代码托管平台类型 | Code hosting platform type
                 *   - repo: 仓库路径 (格式: owner/repo) | Repository path (format: owner/repo)
                 */
                const createProjectResponse = await vercel.projects.createProject({
                    requestBody: {
                        name: projectName,
                        framework: 'nextjs',
                        gitRepository: {
                            type: 'github',
                            repo: 'Viskeyy/github-models-chatbot',
                        },
                    },
                })

                // 调试日志：输出项目创建响应
                // Debug log: Output project creation response
                console.log('createProjectResponse', createProjectResponse)

                // 向客户端推送项目创建成功事件
                // Push project creation success event to client
                controller.enqueue(
                    encoder.encode(
                        createSSEMessage({
                            status: 'PROJECT_CREATED',
                            message: 'project_creation',
                        }),
                    ),
                )

                // ============================================================
                // 步骤 2: 配置项目环境变量
                // Step 2: Configure Project Environment Variables
                // ============================================================

                /**
                 * 为项目创建环境变量
                 * Create environment variables for project
                 *
                 * 参数说明 | Parameters:
                 * - idOrName: 目标项目标识（使用项目名称）| Target project identifier (using project name)
                 * - upsert: 设为 'true' 表示如果变量已存在则更新 | Set to 'true' to update if exists
                 * - requestBody: 环境变量数组 | Array of environment variables
                 *
                 * 环境变量配置 | Environment variable config:
                 * - key: 变量名称 | Variable name
                 * - value: 变量值 | Variable value
                 * - target: 生效环境数组 ['production', 'preview', 'development']
                 *           Target environments array
                 * - type: 变量类型 ('plain' | 'secret' | 'encrypted')
                 *         Variable type
                 *
                 * 注意：敏感信息应使用 'secret' 或 'encrypted' 类型
                 * Note: Sensitive info should use 'secret' or 'encrypted' type
                 */
                const createProjectEnvResponse = await vercel.projects.createProjectEnv({
                    idOrName: projectName,
                    upsert: 'true',
                    requestBody: [
                        {
                            key: 'VIV_API_KEY',
                            value: 'viv api key',
                            target: ['production'],
                            type: 'plain',
                        },
                        {
                            key: 'VIV_ENDPOINT',
                            value: 'viv endpoint',
                            target: ['production'],
                            type: 'plain',
                        },
                    ],
                })

                // 调试日志：输出环境变量创建响应
                // Debug log: Output env creation response
                console.log('createProjectEnvResponse', createProjectEnvResponse)

                // 向客户端推送环境变量配置成功事件
                // Push env configuration success event to client
                controller.enqueue(
                    encoder.encode(
                        createSSEMessage({
                            status: 'PROJECT_ENV_CREATED',
                            message: createProjectEnvResponse.created,
                        }),
                    ),
                )

                // ============================================================
                // 步骤 3: 触发项目部署
                // Step 3: Trigger Project Deployment
                // ============================================================

                /**
                 * 创建新的部署任务
                 * Create new deployment task
                 *
                 * 配置说明 | Configuration:
                 * - name: 部署关联的项目名称 | Project name for deployment
                 * - target: 部署目标环境 | Deployment target environment
                 *   - 'production': 生产环境（绑定主域名）| Production (bound to main domain)
                 *   - 'preview': 预览环境（生成预览 URL）| Preview (generates preview URL)
                 *
                 * - gitSource: Git 源码配置 | Git source configuration
                 *   - type: 代码平台类型 | Code platform type
                 *   - org: 组织/用户名 | Organization/username
                 *   - repo: 仓库名称 | Repository name
                 *   - ref: 分支/标签/commit | Branch/tag/commit reference
                 *
                 * - projectSettings: 项目构建设置（null 表示使用默认值）
                 *                    Project build settings (null means use defaults)
                 *   - framework: 框架类型 | Framework type
                 *   - buildCommand: 自定义构建命令 | Custom build command
                 *   - installCommand: 自定义安装命令 | Custom install command
                 *   - devCommand: 开发服务器命令 | Dev server command
                 *   - outputDirectory: 构建输出目录 | Build output directory
                 *   - commandForIgnoringBuildStep: 跳过构建的条件命令
                 *                                  Command to conditionally skip build
                 */
                const createDeploymentResponse = await vercel.deployments.createDeployment({
                    requestBody: {
                        name: projectName,
                        target: 'production',
                        gitSource: {
                            type: 'github',
                            org: 'Viskeyy',
                            repo: 'github-models-chatbot',
                            ref: 'master',
                        },
                        projectSettings: {
                            framework: null,
                            buildCommand: null,
                            installCommand: null,
                            devCommand: null,
                            outputDirectory: null,
                            commandForIgnoringBuildStep: '',
                        },
                    },
                })

                // 提取部署响应中的关键信息
                // Extract key information from deployment response
                const deploymentId = createDeploymentResponse.id // 部署唯一 ID | Deployment unique ID
                const deploymentUrl = createDeploymentResponse.url // 部署访问 URL | Deployment access URL
                let deployStatus = createDeploymentResponse.status // 当前部署状态 | Current deployment status
                let checkCount = 0 // 轮询计数器 | Polling counter

                // 推送初始部署状态
                // Push initial deployment status
                controller.enqueue(encoder.encode(createSSEMessage({ status: deployStatus })))

                // ============================================================
                // 步骤 4: 轮询部署状态
                // Step 4: Poll Deployment Status
                // ============================================================

                /**
                 * 部署状态轮询循环
                 * Deployment status polling loop
                 *
                 * 继续轮询的条件 | Continue polling conditions:
                 * 1. 状态为 BUILDING（构建中）、INITIALIZING（初始化中）或 QUEUED（排队中）
                 *    Status is BUILDING, INITIALIZING, or QUEUED
                 * 2. 轮询次数未超过最大限制
                 *    Polling count hasn't exceeded maximum limit
                 *
                 * 退出轮询的条件 | Exit polling conditions:
                 * 1. 状态变为 READY（成功）、ERROR（失败）或 CANCELED（取消）
                 *    Status becomes READY, ERROR, or CANCELED
                 * 2. 达到最大轮询次数（超时）
                 *    Maximum polling attempts reached (timeout)
                 */
                while (
                    (deployStatus === 'BUILDING' || deployStatus === 'INITIALIZING' || deployStatus === 'QUEUED') &&
                    checkCount < MAX_CHECKS
                ) {
                    // 等待指定间隔后再次查询，避免过于频繁的 API 调用
                    // Wait for specified interval before next query to avoid excessive API calls
                    await delay(POLLING_INTERVAL_MS)
                    checkCount++

                    // 查询当前部署状态
                    // Query current deployment status
                    const statusResponse = await vercel.deployments.getDeployment({
                        idOrUrl: deploymentId,
                    })
                    deployStatus = statusResponse.status

                    // 如果达到终态，立即退出循环
                    // If reached terminal state, exit loop immediately
                    if (deployStatus === 'READY' || deployStatus === 'ERROR' || deployStatus === 'CANCELED') {
                        break
                    }

                    // 推送当前状态更新给客户端
                    // Push current status update to client
                    controller.enqueue(encoder.encode(createSSEMessage({ status: deployStatus })))
                }

                // ============================================================
                // 步骤 5: 处理最终部署结果
                // Step 5: Handle Final Deployment Result
                // ============================================================

                /**
                 * 根据最终状态发送对应的结果消息
                 * Send corresponding result message based on final status
                 */
                if (deployStatus === 'READY') {
                    // 部署成功 | Deployment successful
                    console.log('createDeploymentResponse', createDeploymentResponse)
                    controller.enqueue(
                        encoder.encode(
                            createSSEMessage({
                                status: 'READY',
                                id: deploymentId,
                                url: deploymentUrl,
                                message: 'Deployment completed successfully',
                            }),
                        ),
                    )
                } else if (deployStatus === 'ERROR') {
                    // 部署失败 | Deployment failed
                    // 可能原因：构建错误、依赖安装失败、配置问题等
                    // Possible causes: build errors, dependency installation failure, config issues, etc.
                    controller.enqueue(
                        encoder.encode(
                            createSSEMessage({
                                status: 'ERROR',
                                id: deploymentId,
                                url: deploymentUrl,
                                error: 'Deployment failed',
                            }),
                        ),
                    )
                } else if (deployStatus === 'CANCELED') {
                    // 部署被取消 | Deployment was canceled
                    // 可能原因：用户手动取消、新部署覆盖等
                    // Possible causes: manual cancellation, superseded by new deployment, etc.
                    controller.enqueue(
                        encoder.encode(
                            createSSEMessage({
                                status: 'CANCELED',
                                id: deploymentId,
                                url: deploymentUrl,
                                error: 'Deployment was canceled',
                            }),
                        ),
                    )
                } else if (checkCount >= MAX_CHECKS) {
                    // 轮询超时 | Polling timeout
                    // 部署可能仍在进行中，但已超过最大等待时间
                    // Deployment may still be in progress but exceeded max wait time
                    controller.enqueue(
                        encoder.encode(
                            createSSEMessage({
                                status: 'TIMEOUT',
                                id: deploymentId,
                                url: deploymentUrl,
                                error: 'Deployment check timeout exceeded',
                            }),
                        ),
                    )
                }

                // 关闭流，表示数据传输完成
                // Close stream to indicate data transmission complete
                controller.close()
            } catch (error) {
                // ============================================================
                // 异常处理 | Exception Handling
                // ============================================================

                /**
                 * 捕获并处理部署过程中的任何异常
                 * Catch and handle any exceptions during deployment process
                 *
                 * 可能的异常来源 | Possible exception sources:
                 * - Vercel API 调用失败（网络错误、认证失败、权限不足）
                 *   Vercel API call failure (network error, auth failure, insufficient permissions)
                 * - 项目名称冲突
                 *   Project name conflict
                 * - 仓库访问权限问题
                 *   Repository access permission issues
                 * - API 速率限制
                 *   API rate limiting
                 */
                const errorMessage = error instanceof Error ? error.message : String(error)

                // 向客户端推送错误信息
                // Push error information to client
                controller.enqueue(
                    encoder.encode(
                        createSSEMessage({
                            status: 'ERROR',
                            error: errorMessage,
                        }),
                    ),
                )

                // 关闭流
                // Close stream
                controller.close()
            }
        },
    })

    // ========================================================================
    // 返回 SSE 响应
    // Return SSE Response
    // ========================================================================

    /**
     * 构造并返回 SSE 响应对象
     * Construct and return SSE Response object
     *
     * 响应头说明 | Response headers:
     * - Content-Type: 'text/event-stream'
     *   标识这是一个 SSE 流 | Identifies this as an SSE stream
     *
     * - Cache-Control: 'no-cache'
     *   禁用缓存，确保客户端接收实时数据 | Disable caching for real-time data
     *
     * - Connection: 'keep-alive'
     *   保持长连接，允许持续推送数据 | Keep connection alive for continuous data push
     */
    return new Response(stream, {
        headers: {
            'Content-Type': 'text/event-stream',
            'Cache-Control': 'no-cache',
            Connection: 'keep-alive',
        },
    })
}
