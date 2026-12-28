# Architecture Dependency Diagram

Generated: 2026-12-28T15:46:01.545Z

```mermaid
graph TB
    subgraph "Frontend"
        Web[Next.js Web App]
        Mobile[Expo Mobile App]
    end
    
    subgraph "Backend"
        Supabase[Supabase Backend]
        API[API Routes]
    end
    
    subgraph "Infrastructure"
        Vercel[Vercel Deployment]
        EAS[EAS Build]
    end
    
    subgraph "Agent System"
        Unified[Unified Agent]
        Reliability[Reliability Agent]
        Cost[Cost Agent]
        Security[Security Agent]
        Docs[Documentation Agent]
        Planning[Planning Agent]
        Observability[Observability Agent]
        Reflection[Reflection Agent]
    end
    
    Web --> Supabase
    Mobile --> Supabase
    Web --> API
    Web --> Vercel
    Mobile --> EAS
    API --> Supabase
    
    Unified --> Reliability
    Unified --> Cost
    Unified --> Security
    Unified --> Docs
    Unified --> Planning
    Unified --> Observability
    Unified --> Reflection
    
    Reliability --> Supabase
    Cost --> Vercel
    Cost --> Supabase
    Cost --> EAS
    Security --> Supabase
    Observability --> Supabase
```

## Module Dependencies

This diagram shows the high-level architecture and how the agent system integrates with the application stack.
