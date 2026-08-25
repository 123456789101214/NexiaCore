import mongoose from 'mongoose';
import dotenv from 'dotenv';
import dns from 'dns';

dotenv.config();

if (process.env.NODE_ENV !== 'production') {
    dns.setServers(['8.8.8.8', '1.1.1.1']);
}

const resetDatabase = async () => {
    try {
        if (!process.env.MONGO_URI) {
            throw new Error('MONGO_URI is missing from .env');
        }

        console.log('\n======================================');
        console.log('⚠️  DATABASE RESET STARTING');
        console.log('======================================\n');

        await mongoose.connect(process.env.MONGO_URI);

        console.log('✅ MongoDB Connected\n');

        const db = mongoose.connection.db;

        const collections = await db
            .listCollections()
            .toArray();

        console.log(`📦 Found ${collections.length} collections\n`);

        for (const collectionInfo of collections) {

            const collectionName = collectionInfo.name;

            // Skip MongoDB internal collections
            if (
                collectionName.startsWith('system.')
            ) {
                continue;
            }

            const collection = db.collection(collectionName);

            const result = await collection.deleteMany({});

            console.log(
                `🗑️  ${collectionName}: ${result.deletedCount} documents deleted`
            );
        }

        console.log('\n======================================');
        console.log('🎉 DATABASE RESET COMPLETED');
        console.log('======================================');

        console.log('\n✅ Collections preserved');
        console.log('✅ Collections structure preserved');
        console.log('✅ Indexes preserved');
        console.log('✅ Database is now empty');
        console.log('❌ All application data deleted\n');

        await mongoose.disconnect();

        console.log('🔌 MongoDB Disconnected');

        process.exit(0);

    } catch (error) {

        console.error('\n❌ DATABASE RESET FAILED');
        console.error(error);

        try {
            await mongoose.disconnect();
        } catch {}

        process.exit(1);
    }
};

resetDatabase();