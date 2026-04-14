const {Server} = require('socket.io');
const cookie = require('cookie');
const jwt = require('jsonwebtoken');
const userModel = require('../models/user.model');
const aiService = require("../services/ai.service")
const messageModel = require("../models/message.model")
const { createMemory, queryMemory} = require("../services/vector.service")
const mongoose = require("mongoose")

function initSocketServer(httpServer) {

    const io = new Server(httpServer, {
        cors: {
            origin: "http://localhost:5173",
            allowedHeaders: ["Conetnt-Type","Authorization"],
            credentials: true
        }
    })

    io.use(async (socket, next)=>{
        const cookies =  cookie.parse(socket.handshake.headers?.cookie || "");

        if(!cookies.token){
            next(new Error("Authentication error: No token provided"))
        }

        try{
            const decoded = jwt.verify(cookies.token, process.env.JWT_SECRET);

            const user = await userModel.findById(decoded.id);

            socket.user = user

            next()

        }catch(err){
            next(new Error("Authentication error: Invalid token"))
        }
    })

    io.on("connection",(socket)=>{
        
        socket.on("ai-message",async(messagePayload)=>{

            // const message = await messageModel.create({
            //     chat: messagePayload.chat,
            //     user: socket.user._id,
            //     content: messagePayload.content,
            //     role: "user"
            // })

            // const vectors = await aiService.generateVector(messagePayload.content)

            const [message, vectors] = await Promise.all([
                messageModel.create({
                    chat: messagePayload.chat,
                    user: socket.user._id,
                    content: messagePayload.content,
                    role: "user"
                }),
                aiService.generateVector(messagePayload.content),
            ])

            await createMemory({
                vectors,
                messageId: message._id.toString(),
                metadata: {
                    chat: messagePayload.chat.toString() ,
                    user: socket.user._id.toString(),
                    text: messagePayload.content
                }
            })
            
            /*
            const memory = await queryMemory({
                queryVector:vectors,
                limit:3,
                metadata:{
                    user: socket.user._id.toString()
                }
            })

            const chatHistory = (await messageModel.find({
                chat: messagePayload.chat
            }).sort({ createdAt: -1}).limit(20).lean()).reverse()

            */

            const [memory,chatHistory] = await Promise.all([
                queryMemory({
                    queryVector:vectors,
                    limit:3,
                    metadata:{
                        user: socket.user._id.toString()
                    }
                }),

                messageModel.find({
                    chat: messagePayload.chat
                }).sort({ createdAt:-1 }).limit(20).lean().then(messages => messages.reverse())
            ])

            const stm = chatHistory.map(item =>{
                return{
                    role: item.role,
                    parts: [{text: item.content}]
                }
            })


            const ltm = [
                {
                    role:"user",
                    parts: [{
                        text:`
                        there are some previous messages from chat, use them to generate response

                        ${memory.map(item => item.metadata.text).join("\n")}
                        
                        `}]
                }
            ]



            const response = await aiService.generateResponse([...ltm, ...stm])


            /*
            const responseMessage = await messageModel.create({
                chat: messagePayload.chat,
                user: socket.user._id,
                content: response,
                role: "model"
            })

            const responseVectors = await aiService.generateVector(response)

            */

            socket.emit('ai-response',{
                content: response,
                chat: messagePayload.chat
            })


            const[ responseMessage, responseVectors] = await Promise.all([
                messageModel.create({
                    chat:messagePayload.chat,
                    user: socket.user._id,
                    content: response,
                    role: "model"
                }),
                aiService.generateVector(response)
            ])

            await createMemory({
                vectors: responseVectors,
                messageId: responseMessage._id.toString(),
                metadata:{
                    chat: messagePayload.chat.toString(),
                    user: socket.user._id.toString(),
                    text: response
                }
            })
        })
    })
}

module.exports = initSocketServer