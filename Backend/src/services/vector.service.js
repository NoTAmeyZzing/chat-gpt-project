// Import the Pinecone library
const { Pinecone } = require('@pinecone-database/pinecone')

// Initialize a Pinecone client with your API key
const pc = new Pinecone({ apiKey: process.env.PINECONE_API_KEY});

const cohortChatGptIndex = pc.index("chat-gpt");

async function createMemory({ vectors, metadata, messageId }){

    if(!vectors || !Array.isArray(vectors) || vectors.length === 0){
        console.error("Invalid Vector");
        return;
    }
    
    await cohortChatGptIndex.upsert([ {
        id: messageId,
        values: vectors,
        metadata
    } ])
}

async function queryMemory({ queryVector, limit = 5, metadata}){

    const data = await cohortChatGptIndex.query({
        vector: queryVector,
        topK: limit,
        filter: metadata ?  metadata : undefined,
        includeMetadata: true
    })

    return data.matches
}

module.exports = {
    createMemory,
    queryMemory
}